import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { AuthContext } from '@/lib/auth/session';
import { createSupabaseAdminClient, hasPrivilegedDbAccess } from '@/lib/database/supabase';
import {
  cancelOrder,
  getRestaurantMenu,
  mutateCart,
  placeOrder,
  previewOrder,
  searchRestaurantsAndDishes,
  trackOrder,
  viewCart,
} from '@/lib/commerce/service';
import {
  CancelOrderSchema,
  CartMutationSchema,
  CitySchema,
  DietSchema,
  PlaceOrderSchema,
  PreviewOrderSchema,
  RestaurantIdSchema,
  TrackOrderSchema,
} from '@/lib/commerce/validation';
import { CommerceError } from '@/lib/guardrails/errors';
import { redactSecrets } from '@/lib/guardrails/sanitizer';

/**
 * Strips verbose/redundant diagnostic fields (`checks`, `hashes`, `disclaimer`, `assumption`,
 * `passedChecks`) and condenses nested `sampleCompatibleDishes` clones inside MCP `content[0].text`
 * (while keeping `structuredContent` 100% intact for typed MCP clients and UI cards) so LLM calls
 * stay lean, fast, and comfortably within free-tier TPM quotas.
 */
const OMITTED_MCP_TEXT_KEYS = new Set([
  'checks',
  'hashes',
  'disclaimer',
  'assumption',
  'passedChecks',
]);

function compactMcpTextValue(value: unknown, key?: string): unknown {
  if (key && OMITTED_MCP_TEXT_KEYS.has(key)) {
    return undefined;
  }
  if (key === 'sampleCompatibleDishes' && Array.isArray(value)) {
    return value.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const entry = item as {
        dish?: { id?: string; name?: string; price?: number; spice_level?: number };
        safetyPassport?: { eta?: { totalEtaMinutes?: number } };
      };
      return entry.dish
        ? {
            id: entry.dish.id,
            name: entry.dish.name,
            price: entry.dish.price,
            spice_level: entry.dish.spice_level,
            eta_min: entry.safetyPassport?.eta?.totalEtaMinutes,
          }
        : compactMcpTextValue(item);
    });
  }
  if (Array.isArray(value)) {
    return value.map((item) => compactMcpTextValue(item));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (OMITTED_MCP_TEXT_KEYS.has(k)) continue;
      out[k] = compactMcpTextValue(v, k);
    }
    return out;
  }
  return value;
}

function mcpSuccess(payload: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(compactMcpTextValue(payload)),
      },
    ],
    structuredContent:
      payload && typeof payload === 'object' && !Array.isArray(payload)
        ? (payload as Record<string, unknown>)
        : { data: payload },
  };
}

function mcpError(err: unknown) {
  if (err instanceof CommerceError) {
    const payload = err.toJSON();
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(payload),
        },
      ],
      structuredContent: payload as unknown as Record<string, unknown>,
    };
  }

  const fallback = {
    ok: false,
    error_code: 'INVALID_INPUT',
    message: redactSecrets(err instanceof Error ? err.message : 'Unexpected tool error.'),
  };
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(fallback),
      },
    ],
    structuredContent: fallback as Record<string, unknown>,
  };
}

async function withToolAudit<T>(
  auth: AuthContext,
  toolName: string,
  fn: () => Promise<T>
) {
  const startedAt = Date.now();
  const auditDb = hasPrivilegedDbAccess()
    ? createSupabaseAdminClient()
    : auth.supabase;
  try {
    const result = await fn();
    await auditDb
      .from('tool_audit_logs')
      .insert({
        user_id: auth.user.id,
        source: 'mcp',
        tool_name: toolName,
        status: 'success',
        latency_ms: Date.now() - startedAt,
      })
      .then(() => {}, () => {});
    return mcpSuccess(result);
  } catch (err) {
    const errorCode = err instanceof CommerceError ? err.code : 'INVALID_INPUT';
    await auditDb
      .from('tool_audit_logs')
      .insert({
        user_id: auth.user.id,
        source: 'mcp',
        tool_name: toolName,
        status: 'error',
        error_code: errorCode,
        latency_ms: Date.now() - startedAt,
      })
      .then(() => {}, () => {});
    return mcpError(err);
  }
}

/**
 * Registers the exact 8 competition-mandated MCP tools backed by the shared
 * Twiggy Commerce + Safety Passport + Smart Rescue + Guardrails service layer.
 */
export function registerTwiggyMcpTools(server: McpServer, auth: AuthContext): void {
  // 1. search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants & Safe Dishes',
      description:
        'Search open restaurants and matching dishes in the user city with deterministic Safety Passport checks. Automatically includes Pareto Smart Rescue alternatives when zero exact matches exist.',
      inputSchema: z.object({
        city: CitySchema.optional().describe('Target city (defaults to authenticated user city).'),
        cuisine: z
          .string()
          .trim()
          .max(60)
          .optional()
          .describe(
            'Optional dataset cuisine filter: South Indian, Chinese, Biryani, Street Food, Healthy, Desserts, North Indian, or Seafood. Never pass meal periods (breakfast/lunch/dinner) or diet names (veg/jain).'
          ),
        query: z
          .string()
          .trim()
          .max(120)
          .optional()
          .describe('Specific dish name (e.g. biryani, dosa, paneer) or exact restaurant name. Omit generic words like dinner/lunch/food.'),
        open_only: z.boolean().optional().default(true).describe('Only return open kitchens.'),
        max_price_band: z.number().int().min(1).max(4).optional(),
        max_budget: z.number().int().positive().optional().describe('Maximum dish price in INR.'),
        max_eta_minutes: z.number().int().positive().optional().describe('Maximum delivery ETA in minutes.'),
        min_spice: z.number().int().min(0).max(5).optional(),
        max_spice: z.number().int().min(0).max(5).optional(),
        min_rating: z.number().min(0).max(5).optional(),
        jain_only: z.boolean().optional(),
        diet: DietSchema.optional().describe('Optional stricter diet filter (cannot relax profile diet).'),
        exclude_allergens: z.array(z.string()).optional().describe('Additional allergens to exclude.'),
        limit: z.number().int().min(1).max(30).optional().default(12),
      }),
    },
    async (args) =>
      withToolAudit(auth, 'search_restaurants', () =>
        searchRestaurantsAndDishes(auth, {
          city: args.city,
          cuisine: args.cuisine,
          query: args.query,
          openOnly: args.open_only,
          maxPriceBand: args.max_price_band,
          maxBudgetRupees: args.max_budget,
          maxEtaMinutes: args.max_eta_minutes,
          minSpiceLevel: args.min_spice,
          maxSpiceLevel: args.max_spice,
          minRating: args.min_rating,
          jainOnly: args.jain_only,
          diet: args.diet,
          excludeAllergens: args.exclude_allergens,
          limit: args.limit,
        })
      )
  );

  // 2. get_menu
  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Retrieve a restaurant menu (e.g. R001) with exact dish IDs (D0001-D3000), authoritative prices, and per-dish Safety Passport receipts.',
      inputSchema: z.object({
        restaurant_id: RestaurantIdSchema.describe('Restaurant ID like R001.'),
        compatible_only: z.boolean().optional().default(false),
        max_price: z.number().int().positive().optional(),
        min_spice: z.number().int().min(0).max(5).optional(),
        max_spice: z.number().int().min(0).max(5).optional(),
        query: z.string().trim().max(100).optional(),
      }),
    },
    async (args) =>
      withToolAudit(auth, 'get_menu', () =>
        getRestaurantMenu(auth, args.restaurant_id, {
          compatibleOnly: args.compatible_only,
          maxPrice: args.max_price,
          minSpice: args.min_spice,
          maxSpice: args.max_spice,
          query: args.query,
        })
      )
  );

  // 3. add_to_cart (supports add, set_quantity, remove, and swap)
  server.registerTool(
    'add_to_cart',
    {
      title: 'Add or Update Cart Item',
      description:
        'Safely add, update quantity, swap, or remove a dish in the authenticated user cart after enforcing open-restaurant, city, dietary, allergen, and budget guardrails. Never set approve_budget_override=true without explicit user consent.',
      inputSchema: CartMutationSchema,
    },
    async (args) =>
      withToolAudit(auth, 'add_to_cart', () => mutateCart(auth, args))
  );

  // 4. view_cart
  server.registerTool(
    'view_cart',
    {
      title: 'View Live Cart & Cart Safety Passport',
      description:
        'Return the authenticated user cart with authoritative backend totals (zero hidden fees), Haversine ETA, cart version, and Cart Safety Passport.',
      inputSchema: z.object({}),
    },
    async () => withToolAudit(auth, 'view_cart', () => viewCart(auth))
  );

  // 5. preview_order
  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order & Generate Confirmation ID',
      description:
        'Revalidate cart safety, diet, allergens, budget, and restaurant availability, returning an itemized summary and short-lived single-use confirmation_id required by place_order.',
      inputSchema: PreviewOrderSchema,
    },
    async (args) => withToolAudit(auth, 'preview_order', () => previewOrder(auth, args))
  );

  // 6. place_order
  server.registerTool(
    'place_order',
    {
      title: 'Place Verified Simulated Order',
      description:
        'Consume a valid single-use confirmation_id from preview_order and atomically place a simulated order. For orders above ₹2,000, Stage-1 returns SECOND_CONFIRMATION_REQUIRED with stage2_confirmation_id requiring explicit Stage-2 confirmation.',
      inputSchema: PlaceOrderSchema,
    },
    async (args) => withToolAudit(auth, 'place_order', () => placeOrder(auth, args))
  );

  // 7. track_order
  server.registerTool(
    'track_order',
    {
      title: 'Track Simulated Order',
      description:
        'Fetch live simulated order status (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED or CANCELLED), timeline events, and stored Safety Passport snapshot.',
      inputSchema: TrackOrderSchema,
    },
    async (args) => withToolAudit(auth, 'track_order', () => trackOrder(auth, args.order_id))
  );

  // 8. cancel_order
  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Eligible Simulated Order',
      description:
        'Cancel an authenticated user order when still eligible (PLACED or ACCEPTED). Rejects orders already PREPARING or later with ORDER_NOT_CANCELLABLE.',
      inputSchema: CancelOrderSchema,
    },
    async (args) =>
      withToolAudit(auth, 'cancel_order', () => cancelOrder(auth, args.order_id, args.reason))
  );
}
