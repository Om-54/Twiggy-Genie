import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createUIMessageStream, type UIMessageChunk } from 'ai';
import type { UserOrderMemory } from '@/lib/commerce/order-memory';
import type { ProfileRow } from '@/lib/database/types';
import { normalizeCuisineOrInferFromQuery } from '@/lib/smart-rescue';

type McpToolCallable = {
  execute: (
    input: Record<string, unknown>,
    options?: { toolCallId: string; messages: unknown[] }
  ) => Promise<unknown>;
};

export interface ExecutedDemoToolStep {
  step: number;
  toolName: string;
  input: Record<string, unknown>;
  output: unknown;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  ek: 1,
  two: 2,
  do: 2,
  three: 3,
  teen: 3,
  four: 4,
  char: 4,
  five: 5,
  panch: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

function unwrapMcpResult(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  if (obj.structuredContent && typeof obj.structuredContent === 'object') {
    return obj.structuredContent as Record<string, unknown>;
  }
  return obj;
}

function parseQuantity(text: string): number | null {
  const digitMatch = /\b(\d{1,2})\b/.exec(text);
  if (digitMatch?.[1]) {
    const n = Number(digitMatch[1]);
    if (n >= 0 && n <= 50) return n;
  }
  const lower = text.toLowerCase();
  for (const [word, val] of Object.entries(NUMBER_WORDS)) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(lower)) return val;
  }
  return null;
}

function extractSearchFiltersFromText(text: string): Record<string, unknown> {
  const lower = text.toLowerCase();
  const params: Record<string, unknown> = {};

  const budgetMatch =
    /(?:under|below|within|max|budget|upto|up to|<=?)\s*₹?\s*(\d{2,5})/i.exec(text) ??
    /₹\s*(\d{2,5})/i.exec(text);
  if (budgetMatch?.[1]) {
    params.max_budget = Number(budgetMatch[1]);
  }

  const etaMatch = /(?:within|under|in|<=?)\s*(\d{1,3})\s*(?:min|mins|minutes)/i.exec(text);
  if (etaMatch?.[1]) {
    params.max_eta_minutes = Number(etaMatch[1]);
  }

  if (/\b(?:spicy|teekha|hot|masaledar)\b/i.test(lower)) {
    params.min_spice = 3;
  }

  if (/\bjain\b/i.test(lower)) {
    params.diet = 'jain';
    params.jain_only = true;
  } else if (/\b(?:veg|vegetarian|shakahari)\b/i.test(lower) && !/\bnon[\s-]?veg\b/i.test(lower)) {
    params.diet = 'veg';
  } else if (/\beggetarian\b/i.test(lower)) {
    params.diet = 'eggetarian';
  }

  const allergenMatches: string[] = [];
  const noAllergenRegex =
    /(?:without|no|free\s+from|bina|allergic\s+to)\s+(peanuts?|moongfali|tree[\s_-]?nuts?|dairy|milk|lactose|soy|soya|gluten|wheat|eggs?|shellfish|prawn|shrimp)/gi;
  let m: RegExpExecArray | null;
  while ((m = noAllergenRegex.exec(text)) !== null) {
    if (m[1]) allergenMatches.push(m[1].toLowerCase().trim());
  }
  if (allergenMatches.length > 0) {
    params.exclude_allergens = [...new Set(allergenMatches)];
  }

  const detectedCuisine = normalizeCuisineOrInferFromQuery(lower);
  if (detectedCuisine) {
    params.cuisine = detectedCuisine;
  }

  // Extract specific dish keywords when named cleanly
  const dishHints = [
    'paneer biryani',
    'chicken biryani',
    'masala dosa',
    'paneer',
    'biryani',
    'dosa',
    'idli',
    'poha',
    'thali',
    'noodles',
    'fried rice',
    'manchurian',
    'momos',
    'khichdi',
    'pulao',
    'chole',
    'dal',
    'vada pav',
    'pav bhaji',
    'salad',
    'brownie',
    'gulab jamun',
    'prawn',
    'fish',
    'mutton',
  ];
  for (const hint of dishHints) {
    if (lower.includes(hint)) {
      params.query = hint;
      break;
    }
  }

  return params;
}

function findPriorState(priorTraces: unknown[]) {
  let lastSearchDishes: Array<{
    dish: { id: string; name: string; price: number; spice_level: number; restaurant_id: string };
    restaurant: { id: string; name: string };
    safetyPassport: { eta: { totalEtaMinutes: number } };
  }> = [];
  let lastRescueDishes: Array<{ dishId: string; dishName: string; priceRupees: number }> = [];
  let lastConfirmationId: string | null = null;
  let lastStage2ConfirmationId: string | null = null;
  let lastOrderId: string | null = null;

  for (const trace of priorTraces) {
    if (!trace || typeof trace !== 'object') continue;
    const t = trace as Record<string, unknown>;
    const toolName = String(t.toolName ?? '');
    const sc = unwrapMcpResult(t.output);

    if (toolName === 'search_restaurants') {
      if (Array.isArray(sc.topMatchingDishes) && sc.topMatchingDishes.length > 0) {
        lastSearchDishes = sc.topMatchingDishes as typeof lastSearchDishes;
      }
      const rescue = sc.smartRescue as { alternatives?: typeof lastRescueDishes } | null | undefined;
      if (rescue && Array.isArray(rescue.alternatives)) {
        lastRescueDishes = rescue.alternatives;
      }
    } else if (toolName === 'preview_order' && typeof sc.confirmation_id === 'string') {
      lastConfirmationId = sc.confirmation_id;
      lastStage2ConfirmationId = null;
    } else if (toolName === 'place_order') {
      if (typeof sc.stage2_confirmation_id === 'string') {
        lastStage2ConfirmationId = sc.stage2_confirmation_id;
      }
      if (sc.order && typeof sc.order === 'object') {
        const ord = sc.order as Record<string, unknown>;
        if (typeof ord.id === 'string') lastOrderId = ord.id;
        lastConfirmationId = null;
        lastStage2ConfirmationId = null;
      }
    } else if (toolName === 'track_order' && sc.order && typeof sc.order === 'object') {
      const ord = sc.order as Record<string, unknown>;
      if (typeof ord.id === 'string') lastOrderId = ord.id;
    } else if (toolName === 'add_to_cart') {
      lastConfirmationId = null;
      lastStage2ConfirmationId = null;
    }
  }

  return {
    lastSearchDishes,
    lastRescueDishes,
    lastConfirmationId,
    lastStage2ConfirmationId,
    lastOrderId,
  };
}

export function createLocalDemoMcpStream(params: {
  userText: string;
  profile: ProfileRow;
  orderMemory?: UserOrderMemory;
  priorToolTraces: unknown[];
  mcpTools: Record<string, unknown>;
  supabase: SupabaseClient;
  onComplete: (result: {
    text: string;
    toolTrace: ExecutedDemoToolStep[];
  }) => Promise<void>;
  onCleanup: () => Promise<void>;
}): ReadableStream<UIMessageChunk> {
  const { userText, profile, orderMemory, priorToolTraces, mcpTools, supabase, onComplete, onCleanup } = params;

  return createUIMessageStream({
    execute: async ({ writer }) => {
      const executedSteps: ExecutedDemoToolStep[] = [];
      const messageId = randomUUID();
      writer.write({ type: 'start', messageId });

      const callTool = async (
        toolName: string,
        input: Record<string, unknown>
      ): Promise<Record<string, unknown>> => {
        const tool = mcpTools[toolName] as McpToolCallable | undefined;
        if (!tool || typeof tool.execute !== 'function') {
          throw new Error(`MCP tool ${toolName} is unavailable.`);
        }
        const toolCallId = `local_${randomUUID().slice(0, 8)}`;
        writer.write({ type: 'start-step' });
        writer.write({
          type: 'tool-input-available',
          toolCallId,
          toolName,
          input,
          dynamic: true,
        });
        const output = await tool.execute(input, { toolCallId, messages: [] });
        writer.write({
          type: 'tool-output-available',
          toolCallId,
          output,
          dynamic: true,
        });
        writer.write({ type: 'finish-step' });
        executedSteps.push({
          step: executedSteps.length + 1,
          toolName,
          input,
          output,
        });
        return unwrapMcpResult(output);
      };

      let replyText = '';
      try {
        const lower = userText.trim().toLowerCase();
        const prior = findPriorState(priorToolTraces);

        // 1. Explicit approval of a specific dish option (e.g. from Smart Rescue)
        const approveDishMatch = /approve.*\b(D\d{4})\b/i.exec(userText);
        if (approveDishMatch?.[1]) {
          const added = await callTool('add_to_cart', {
            action: 'add',
            dish_id: approveDishMatch[1],
            quantity: 1,
            replace_cart: true,
            approve_budget_override: true,
          });
          if (added.ok === false) {
            replyText = `I tried adding ${approveDishMatch[1]}, but safety guardrails reported: ${String(added.message ?? 'Blocked')}.`;
          } else {
            replyText = `Added approved option ${approveDishMatch[1]} to your cart. Cart total: ₹${String(added.totalRupees ?? 0)} (ETA ${String(added.etaMinutes ?? 0)} min). Say "Preview my order" whenever ready.`;
          }
        }
        // 2. Explicit order confirmation (Stage-1 or Stage-2)
        else if (
          /\b(?:yes|confirm|proceed)\b.*\border\b|\byes,?\s*confirm\b|\bconfirm\s+(?:high[- ]value|stage\s*2)\b/i.test(
            lower
          ) &&
          !/preview/i.test(lower)
        ) {
          if (prior.lastStage2ConfirmationId && prior.lastConfirmationId) {
            const placed = await callTool('place_order', {
              confirmation_id: prior.lastConfirmationId,
              second_confirmation_id: prior.lastStage2ConfirmationId,
              confirm_high_value: true,
            });
            if (placed.order && typeof placed.order === 'object') {
              const ord = placed.order as Record<string, unknown>;
              replyText = `Simulated high-value order placed! Order ID: ${String(ord.id)} at ${String(ord.restaurant_name)} for ₹${String(ord.total_rupees)}. Status: ${String(placed.effectiveStatus ?? 'PLACED')}. (Simulated demo order — no real charge or delivery.)`;
            } else {
              replyText = String(placed.message ?? 'Unable to complete Stage-2 confirmation.');
            }
          } else if (prior.lastConfirmationId) {
            const placed = await callTool('place_order', {
              confirmation_id: prior.lastConfirmationId,
            });
            if (placed.status === 'SECOND_CONFIRMATION_REQUIRED') {
              replyText = `This order totals ₹${String(placed.total_rupees)}, exceeding the ₹2,000 threshold${placed.budget_excess_rupees ? ` (+₹${String(placed.budget_excess_rupees)} over your budget)` : ''}. Please reply "Yes, confirm high-value order" to complete Stage-2 verification.`;
            } else if (placed.order && typeof placed.order === 'object') {
              const ord = placed.order as Record<string, unknown>;
              replyText = `Simulated order placed! Order ID: ${String(ord.id)} • ${String(ord.restaurant_name)} • Total ₹${String(ord.total_rupees)} • ETA ${String(ord.eta_minutes)} min. Say "Track my order" to follow delivery stages.`;
            } else {
              replyText = `Confirmation failed: ${String(placed.message ?? 'Please preview your order again.')}`;
            }
          } else {
            const preview = await callTool('preview_order', {});
            if (preview.confirmation_id) {
              replyText = `I generated a fresh order preview at ${String((preview.restaurant as { name?: string })?.name ?? '')} totaling ₹${String(preview.total_rupees)} (ETA ${String(preview.eta_minutes)} min). Reply "Yes, confirm my order" to place this simulated order.`;
            } else {
              replyText = String(preview.message ?? 'Add a dish to your cart first before confirming an order.');
            }
          }
        }
        // 3. Track order
        else if (/\btrack\b.*\border\b|\border\s+status\b/i.test(lower)) {
          const explicitOrderId = /\b(ORD-[A-Z0-9-]+)\b/i.exec(userText)?.[1] ?? prior.lastOrderId;
          let targetOrderId = explicitOrderId;
          if (!targetOrderId) {
            const { data: latestOrd } = await supabase
              .from('orders')
              .select('id')
              .eq('user_id', profile.user_id)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            if (latestOrd?.id) targetOrderId = String(latestOrd.id);
          }

          if (!targetOrderId) {
            replyText = 'You do not have an active simulated order to track yet. Try ordering a dish first!';
          } else {
            const tracked = await callTool('track_order', { order_id: targetOrderId });
            const ord = tracked.order as Record<string, unknown> | undefined;
            if (ord) {
              replyText = `Order ${String(ord.id)} from ${String(ord.restaurant_name)} is currently ${String(tracked.effectiveStatus ?? ord.status)} (₹${String(ord.total_rupees)}, ETA ${String(ord.eta_minutes)} min). Cancellable: ${tracked.cancellable ? 'Yes' : 'No'}.`;
            } else {
              replyText = String(tracked.message ?? 'Could not find that order.');
            }
          }
        }
        // 4. Cancel order
        else if (/\bcancel\b.*\border\b/i.test(lower)) {
          let targetOrderId =
            /\b(ORD-[A-Z0-9-]+)\b/i.exec(userText)?.[1] ?? prior.lastOrderId;
          if (!targetOrderId) {
            const { data: latestOrd } = await supabase
              .from('orders')
              .select('id')
              .eq('user_id', profile.user_id)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            if (latestOrd?.id) targetOrderId = String(latestOrd.id);
          }
          if (!targetOrderId) {
            replyText = 'No placed simulated order found to cancel.';
          } else {
            const cancelled = await callTool('cancel_order', {
              order_id: targetOrderId,
              reason: 'Requested by user in Local Demo Genie.',
            });
            replyText =
              cancelled.effectiveStatus === 'CANCELLED'
                ? `Order ${targetOrderId} has been cancelled cleanly.`
                : String(cancelled.message ?? `Unable to cancel ${targetOrderId}.`);
          }
        }
        // 5. Preview / checkout / place order (asks before placing)
        else if (/\b(?:preview|checkout|place\s+(?:the\s+|my\s+)?order)\b/i.test(lower)) {
          const preview = await callTool('preview_order', {});
          if (preview.confirmation_id) {
            const rest = preview.restaurant as { name?: string } | undefined;
            replyText = `Order Preview Ready (${String(rest?.name ?? 'Restaurant')}): Total ₹${String(preview.total_rupees)}, ETA ${String(preview.eta_minutes)} min, Safety Passport checked (${profile.diet}, allergens: ${profile.allergens.join(', ') || 'none'}). Reply "Yes, confirm my order" to place this simulated order${Number(preview.total_rupees) > 2000 ? ' (requires Stage-2 > ₹2,000 verification)' : ''}.`;
          } else {
            replyText = String(preview.message ?? 'Your cart is empty. Search and add a safe dish first!');
          }
        }
        // 6. Show cart
        else if (/\b(?:show|view|check)\b.*\bcart\b|^cart$/i.test(lower)) {
          const cart = await callTool('view_cart', {});
          const items = Array.isArray(cart.items)
            ? (cart.items as Array<{ dish: { id: string; name: string }; quantity: number; lineTotalRupees: number }>)
            : [];
          if (items.length === 0) {
            replyText = 'Your cart is currently empty. Ask me to find dishes in your city!';
          } else {
            const lines = items.map(
              (i) => `• ${i.dish.name} (${i.dish.id}) × ${i.quantity} = ₹${i.lineTotalRupees}`
            );
            replyText = `Here is your live cart (${String((cart.restaurant as { name?: string })?.name ?? '')}):\n${lines.join('\n')}\nTotal: ₹${String(cart.totalRupees)} (Zero hidden fees) • ETA ${String(cart.etaMinutes)} min.`;
          }
        }
        // 7. Remove dish from cart
        else if (/\b(?:remove|delete|clear)\b/i.test(lower)) {
          const cart = await callTool('view_cart', {});
          const items = Array.isArray(cart.items)
            ? (cart.items as Array<{ dish: { id: string; name: string } }>)
            : [];
          const explicitDishId = /\b(D\d{4})\b/i.exec(userText)?.[1] ?? items[0]?.dish.id;
          if (!explicitDishId) {
            replyText = 'Your cart is already empty.';
          } else {
            const removed = await callTool('add_to_cart', {
              action: 'remove',
              dish_id: explicitDishId,
              quantity: 0,
            });
            replyText =
              removed.ok === false
                ? String(removed.message)
                : `Removed ${explicitDishId} from your cart. Remaining total: ₹${String(removed.totalRupees ?? 0)}.`;
          }
        }
        // 8. Swap item ("swap it for something less spicy" or replacement)
        else if (/\b(?:swap|replace|instead|less\s+spicy|milder)\b/i.test(lower)) {
          const cart = await callTool('view_cart', {});
          const items = Array.isArray(cart.items)
            ? (cart.items as Array<{ dish: { id: string; name: string; spice_level: number; restaurant_id: string }; quantity: number }>)
            : [];
          if (items.length === 0) {
            replyText = 'Your cart is currently empty — search for a dish and add one first, then I can swap it.';
          } else {
            const current = items[0]!;
            const maxSpice = /\bless\s+spicy|milder\b/i.test(lower)
              ? Math.max(0, current.dish.spice_level - 1)
              : undefined;
            const menu = await callTool('get_menu', {
              restaurant_id: current.dish.restaurant_id,
              compatible_only: true,
              ...(maxSpice !== undefined ? { max_spice: maxSpice } : {}),
            });
            const candidates = Array.isArray(menu.dishes)
              ? (menu.dishes as Array<{ dish: { id: string; name: string; price: number; spice_level: number } }>).filter(
                  (d) => d.dish.id !== current.dish.id
                )
              : [];
            if (candidates.length === 0) {
              replyText = `I couldn't find another safe replacement inside ${(menu.restaurant as { name?: string })?.name ?? current.dish.restaurant_id} matching spice ≤ ${maxSpice ?? 5}. Would you like to search other ${profile.city} kitchens?`;
            } else {
              const pick = candidates[0]!.dish;
              const swapped = await callTool('add_to_cart', {
                action: 'swap',
                dish_id: pick.id,
                swap_from_dish_id: current.dish.id,
                quantity: current.quantity,
              });
              replyText =
                swapped.ok === false
                  ? String(swapped.message)
                  : `Swapped ${current.dish.name} for ${pick.name} (${pick.id}, Spice ${pick.spice_level}/5, ₹${pick.price}). Updated cart total: ₹${String(swapped.totalRupees)}.`;
            }
          }
        }
        // 9. Quantity update ("make it two" / "make it 3")
        else if (/\bmake\s+it\b|\bquantity\b/i.test(lower)) {
          const qty = parseQuantity(lower);
          const cart = await callTool('view_cart', {});
          const items = Array.isArray(cart.items)
            ? (cart.items as Array<{ dish: { id: string; name: string } }>)
            : [];
          if (!qty || qty < 1) {
            replyText = 'Which exact quantity (1–50) would you like me to set?';
          } else if (items.length === 0) {
            replyText = 'Your cart is empty right now. Which dish would you like to add first?';
          } else {
            const target = items[0]!;
            const upd = await callTool('add_to_cart', {
              action: 'set_quantity',
              dish_id: target.dish.id,
              quantity: qty,
            });
            replyText =
              upd.ok === false
                ? String(upd.message)
                : `Updated ${target.dish.name} to quantity ${qty}. New cart total: ₹${String(upd.totalRupees)} (Zero hidden fees).`;
          }
        }
        // 10. Add explicit dish ID or "first dish" to cart
        else if (/\badd\b/i.test(lower) && (/\bD\d{4}\b/i.test(userText) || /\b(?:first|second|third|this)\b/i.test(lower))) {
          const explicitDishId = /\b(D\d{4})\b/i.exec(userText)?.[1];
          const pickIdx = /\bsecond\b/i.test(lower) ? 1 : /\bthird\b/i.test(lower) ? 2 : 0;
          const targetDishId =
            explicitDishId ??
            prior.lastSearchDishes[pickIdx]?.dish.id ??
            prior.lastRescueDishes[pickIdx]?.dishId;

          if (!targetDishId) {
            replyText = 'Search for dishes first (for example: "Show vegetarian food under ₹300"), then ask me to add the first dish.';
          } else {
            const qty = parseQuantity(lower) ?? 1;
            const added = await callTool('add_to_cart', {
              action: 'add',
              dish_id: targetDishId,
              quantity: qty,
            });
            replyText =
              added.ok === false
                ? `Blocked adding ${targetDishId}: ${String(added.message)}`
                : `Added ${targetDishId} × ${qty} to your cart. Cart total: ₹${String(added.totalRupees)} (ETA ${String(added.etaMinutes)} min). Say "Preview my order" when ready.`;
          }
        }
        // 11. Preference memory ("Order my usual" / "Repeat my last order")
        else if (/\busual\b|\brepeat\s+(?:my\s+)?(?:last\s+)?order\b/i.test(lower)) {
          if (!orderMemory || !orderMemory.hasHistory) {
            replyText = `You don't have any past completed orders on file yet for "your usual". Ask me what cuisine or budget you'd like in ${profile.city}, and I'll find verified safe dishes right away!`;
          } else if (orderMemory.safeUsualDishes.length === 0) {
            const filters = orderMemory.favoriteCuisines[0]
              ? { cuisine: orderMemory.favoriteCuisines[0] }
              : {};
            await callTool('search_restaurants', filters);
            replyText = `Your previous orders no longer match your current ${profile.city} (${profile.diet}, allergens: ${profile.allergens.join(', ') || 'none'}) safety profile or kitchen availability, so I refused blind re-ordering and searched fresh compatible options instead.`;
          } else {
            const fav = orderMemory.safeUsualDishes[0]!;
            const added = await callTool('add_to_cart', {
              action: 'add',
              dish_id: fav.dishId,
              quantity: fav.lastQuantity,
              replace_cart: true,
            });
            if (added.ok === false) {
              replyText = `Found your usual (${fav.dishName} at ${fav.restaurantName}, ordered ${fav.orderCount}×), but live guardrails paused it: ${String(added.message)}`;
            } else {
              const preview = await callTool('preview_order', {});
              if (preview.confirmation_id) {
                replyText = `Loaded your usual: ${fav.dishName} (${fav.dishId}) × ${fav.lastQuantity} from ${fav.restaurantName} (ordered ${fav.orderCount} time(s), favorite cuisine: ${orderMemory.favoriteCuisines[0] ?? fav.cuisine}). Preview ready at ₹${String(preview.total_rupees)} (ETA ${String(preview.eta_minutes)} min). Reply "Yes, confirm my order" to place it!`;
              } else {
                replyText = `Added your usual (${fav.dishName} × ${fav.lastQuantity}) to cart at ₹${String(added.totalRupees)}. Say "Preview my order" to review checkout.`;
              }
            }
          }
        }
        // 12. Ambiguous / unknown restaurant clarification
        else if (
          /\bspice house 7\b|\bsomething nice\b|\bsurprise me\b/i.test(lower)
        ) {
          replyText = `I couldn't find an exact match for that request without risking your ${profile.city} (${profile.diet}) safety filters. Could you tell me which cuisine or dish you'd like in ${profile.city}, or open the Restaurants Explorer?`;
        }
        // 13. Default: dataset-backed search_restaurants via MCP
        else {
          const filters = extractSearchFiltersFromText(userText);
          const searchResult = await callTool('search_restaurants', filters);
          const matches = Array.isArray(searchResult.topMatchingDishes)
            ? (searchResult.topMatchingDishes as Array<{
                dish: { id: string; name: string; price: number; spice_level: number };
                restaurant: { id: string; name: string };
                safetyPassport: { eta: { totalEtaMinutes: number } };
              }>)
            : [];

          if (matches.length > 0) {
            const top3 = matches.slice(0, 3);
            const lines = top3.map(
              (m, idx) =>
                `${idx + 1}. ${m.dish.name} (${m.dish.id}) from ${m.restaurant.name} (${m.restaurant.id}) — ₹${m.dish.price} • ~${m.safetyPassport.eta.totalEtaMinutes} min • Spice ${m.dish.spice_level}/5 • No listed allergen match`
            );
            replyText = `Found ${matches.length} verified safe dish(es) in ${String(searchResult.city ?? profile.city)} matching your constraints:\n${lines.join('\n')}\n\nNote: "No listed allergen match" reflects menu tags only and does not guarantee absence of kitchen cross-contamination. Say "Add the first dish to my cart" or click Add below.`;
          } else {
            const rescue = searchResult.smartRescue as {
              explanation?: string;
              clarifyingQuestion?: string;
              alternatives?: Array<{
                dishId: string;
                dishName: string;
                restaurantName: string;
                priceRupees: number;
                etaMinutes: number;
                budgetDeltaRupees: number;
                etaDeltaMinutes: number;
              }>;
            } | null;

            if (rescue && Array.isArray(rescue.alternatives) && rescue.alternatives.length > 0) {
              const altLines = rescue.alternatives.slice(0, 3).map(
                (a, idx) =>
                  `${idx + 1}. ${a.dishName} (${a.dishId}) at ${a.restaurantName} — ₹${a.priceRupees} (${a.budgetDeltaRupees > 0 ? `+₹${a.budgetDeltaRupees}` : 'within budget'}) • ${a.etaMinutes} min (${a.etaDeltaMinutes > 0 ? `+${a.etaDeltaMinutes}m` : 'within ETA'})`
              );
              replyText = `${rescue.explanation ?? 'No exact match found under all flexible constraints.'}\nSafe Smart Rescue options (hard ${profile.diet}/allergen rules preserved):\n${altLines.join('\n')}\n\n${rescue.clarifyingQuestion ?? 'Which option should I add after adjusting your flexible limit?'}`;
            } else {
              replyText = `${rescue?.explanation ?? `No verified compatible dishes matched that search in ${profile.city}.`} Could you relax a cuisine, budget, or spice filter while keeping your ${profile.diet}/allergen protections?`;
            }
          }
        }
      } catch (err) {
        replyText = `Unable to process local command: ${err instanceof Error ? err.message : String(err)}`;
      }

      const finalText = `[Local Demo Mode — Gemini API not connected]\n${replyText}`;
      const textId = `txt_${randomUUID().slice(0, 8)}`;
      writer.write({ type: 'text-start', id: textId });
      // Stream smoothly in word chunks so the live UI demonstrates token streaming
      const chunks = finalText.match(/\S+\s*/g) ?? [finalText];
      for (const chunk of chunks) {
        writer.write({ type: 'text-delta', id: textId, delta: chunk });
      }
      writer.write({ type: 'text-end', id: textId });
      writer.write({ type: 'finish', finishReason: 'stop' });

      try {
        await onComplete({ text: finalText, toolTrace: executedSteps });
      } finally {
        await onCleanup();
      }
    },
  });
}
