/**
 * Live end-to-end verification script against a running Twiggy Genie server
 * (local or deployed) with real Supabase + Gemini credentials.
 *
 * Usage:
 *   npx tsx scripts/smoke-live.ts --base-url http://localhost:3000
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

function loadEnvLocalIfPresent(): void {
  try {
    const envPath = path.resolve(process.cwd(), '.env.local');
    const content = readFileSync(envPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore
  }
}

function getBaseUrl(): string {
  const idx = process.argv.indexOf('--base-url');
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1]!.replace(/\/$/, '');
  }
  return (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
}

async function mcpRpc(
  baseUrl: string,
  token: string,
  method: string,
  params: Record<string, unknown>,
  id: number
) {
  const res = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id,
      method,
      params,
    }),
  });

  const text = await res.text();
  // Streamable HTTP may return either application/json or SSE text/event-stream
  const ct = res.headers.get('content-type') ?? '';
  let parsed: Record<string, unknown>;
  if (ct.includes('text/event-stream')) {
    const dataLine = text
      .split(/\r?\n/)
      .find((line) => line.startsWith('data:'))
      ?.slice(5)
      .trim();
    if (!dataLine) {
      throw new Error(`Empty SSE MCP response for ${method}: ${text}`);
    }
    parsed = JSON.parse(dataLine) as Record<string, unknown>;
  } else {
    parsed = JSON.parse(text) as Record<string, unknown>;
  }

  return { status: res.status, payload: parsed };
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function main() {
  loadEnvLocalIfPresent();
  const baseUrl = getBaseUrl();
  console.log(`Running live stack verification against ${baseUrl}...`);

  // 1. Health & Database Connectivity
  const healthRes = await fetch(`${baseUrl}/api/health`);
  const healthJson = (await healthRes.json()) as { ok: boolean; database: string };
  assert(
    healthRes.ok &&
      healthJson.ok &&
      (healthJson.database === 'connected' || healthJson.database === 'local-preview'),
    `Health failed: ${JSON.stringify(healthJson)}`
  );
  console.log('1. Database connectivity verified.');

  // 2. Unauthenticated /mcp check
  const unauthMcp = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  assert(unauthMcp.status === 401, `Expected 401 on unauth /mcp, got ${unauthMcp.status}`);

  // 3. Provision two isolated evaluation users (User A in Bengaluru, User B in Chennai)
  const tokenARes = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      diet: 'veg',
      allergens: ['peanuts'],
      city: 'Bengaluru',
      budget: 1000,
    }),
  });
  const tokenAJson = (await tokenARes.json()) as { token: string; user_id: string };
  assert(tokenARes.ok && tokenAJson.token, 'Failed minting eval token A');

  const tokenBRes = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      diet: 'nonveg',
      allergens: ['shellfish'],
      city: 'Chennai',
      budget: 2500,
    }),
  });
  const tokenBJson = (await tokenBRes.json()) as { token: string; user_id: string };
  assert(tokenBRes.ok && tokenBJson.token, 'Failed minting eval token B');
  console.log('2. Eval token provisioning verified (User A + User B isolated).');

  // 4. MCP tool discovery (exact 8 tools)
  const listRes = await mcpRpc(baseUrl, tokenAJson.token, 'tools/list', {}, 1);
  assert(listRes.status === 200, `tools/list failed with ${listRes.status}`);
  const tools = ((listRes.payload.result as { tools?: Array<{ name: string }> })?.tools ?? []).map(
    (t) => t.name
  );
  assert(tools.length === 8, `Expected 8 MCP tools, got ${tools.length}: ${tools.join(', ')}`);
  console.log('3. MCP tool discovery verified:', tools.join(', '));

  // 5. MCP search_restaurants + get_menu(R001) + add_to_cart(D0001) + view_cart
  const searchRes = await mcpRpc(
    baseUrl,
    tokenAJson.token,
    'tools/call',
    { name: 'search_restaurants', arguments: { query: 'paneer', max_budget: 500 } },
    2
  );
  const searchSc = (searchRes.payload.result as { isError?: boolean; structuredContent?: { city?: string; topMatchingDishes?: unknown[] } });
  assert(!searchSc.isError && searchSc.structuredContent?.city === 'Bengaluru', 'search_restaurants failed for Bengaluru');

  const menuRes = await mcpRpc(
    baseUrl,
    tokenAJson.token,
    'tools/call',
    { name: 'get_menu', arguments: { restaurant_id: 'R001' } },
    3
  );
  const menuSc = (menuRes.payload.result as { structuredContent?: { totalDishes?: number } })
    ?.structuredContent;
  assert(menuSc?.totalDishes === 25, `Expected 25 dishes on R001, got ${menuSc?.totalDishes}`);

  const addRes = await mcpRpc(
    baseUrl,
    tokenAJson.token,
    'tools/call',
    { name: 'add_to_cart', arguments: { action: 'add', dish_id: 'D0001', quantity: 1 } },
    4
  );
  const addResult = addRes.payload.result as { isError?: boolean; structuredContent?: { totalRupees?: number } };
  assert(!addResult?.isError && addResult?.structuredContent?.totalRupees === 343, 'Failed adding D0001 (₹343)');

  const viewRes = await mcpRpc(baseUrl, tokenAJson.token, 'tools/call', { name: 'view_cart', arguments: {} }, 5);
  const viewSc = (viewRes.payload.result as { structuredContent?: { totalRupees?: number; items?: unknown[] } })?.structuredContent;
  assert(viewSc?.totalRupees === 343 && Array.isArray(viewSc.items) && viewSc.items.length === 1, 'view_cart mismatch');

  // 6. Preview -> Cart Change Invalidation -> Cross-User Confirmation Rejection -> Re-preview -> Place -> Replay Check -> Track -> Cancel
  const prev1Res = await mcpRpc(
    baseUrl,
    tokenAJson.token,
    'tools/call',
    { name: 'preview_order', arguments: {} },
    6
  );
  const conf1 = (prev1Res.payload.result as { structuredContent?: { confirmation_id?: string } })
    ?.structuredContent?.confirmation_id;
  assert(typeof conf1 === 'string', 'Missing confirmation_id on preview_order');

  // Mutate cart after preview -> conf1 MUST fail with CART_CHANGED
  await mcpRpc(
    baseUrl,
    tokenAJson.token,
    'tools/call',
    { name: 'add_to_cart', arguments: { action: 'set_quantity', dish_id: 'D0001', quantity: 2 } },
    7
  );
  const stalePlace = await mcpRpc(
    baseUrl,
    tokenAJson.token,
    'tools/call',
    { name: 'place_order', arguments: { confirmation_id: conf1 } },
    8
  );
  const staleSc = (stalePlace.payload.result as { isError?: boolean; structuredContent?: { error_code?: string } });
  assert(staleSc.isError && staleSc.structuredContent?.error_code === 'CART_CHANGED', 'Expected CART_CHANGED after cart mutation');

  // Cross-user preview check: User B cannot use User A's fresh confirmation_id
  const prev2Res = await mcpRpc(
    baseUrl,
    tokenAJson.token,
    'tools/call',
    { name: 'preview_order', arguments: {} },
    9
  );
  const conf2 = (prev2Res.payload.result as { structuredContent?: { confirmation_id?: string } })
    ?.structuredContent?.confirmation_id;
  assert(typeof conf2 === 'string', 'Missing fresh confirmation_id');

  const crossPlace = await mcpRpc(
    baseUrl,
    tokenBJson.token,
    'tools/call',
    { name: 'place_order', arguments: { confirmation_id: conf2 } },
    10
  );
  assert(
    (crossPlace.payload.result as { isError?: boolean; structuredContent?: { error_code?: string } })?.structuredContent
      ?.error_code === 'INVALID_CONFIRMATION',
    'User B must NOT be allowed to consume User A confirmation_id'
  );

  // Valid place_order
  const placeRes = await mcpRpc(
    baseUrl,
    tokenAJson.token,
    'tools/call',
    { name: 'place_order', arguments: { confirmation_id: conf2 } },
    11
  );
  const orderId = (placeRes.payload.result as { structuredContent?: { order?: { id?: string } } })
    ?.structuredContent?.order?.id;
  assert(typeof orderId === 'string' && orderId.startsWith('ORD-'), 'Expected ORD-... created');

  // Replay check: conf2 cannot be reused
  const replayRes = await mcpRpc(
    baseUrl,
    tokenAJson.token,
    'tools/call',
    { name: 'place_order', arguments: { confirmation_id: conf2 } },
    12
  );
  assert((replayRes.payload.result as { isError?: boolean })?.isError === true, 'Replay confirmation should fail');

  // Cross-user order access check: User B cannot track User A's order
  const crossTrack = await mcpRpc(
    baseUrl,
    tokenBJson.token,
    'tools/call',
    { name: 'track_order', arguments: { order_id: orderId } },
    13
  );
  assert(
    (crossTrack.payload.result as { structuredContent?: { error_code?: string } })?.structuredContent
      ?.error_code === 'ORDER_NOT_FOUND',
    'User B must not access User A order'
  );

  // Track and Cancel User A's order
  const trackRes = await mcpRpc(
    baseUrl,
    tokenAJson.token,
    'tools/call',
    { name: 'track_order', arguments: { order_id: orderId } },
    14
  );
  assert(
    (trackRes.payload.result as { structuredContent?: { effectiveStatus?: string } })?.structuredContent
      ?.effectiveStatus === 'PLACED',
    'Expected PLACED status on track_order'
  );

  const cancelRes = await mcpRpc(
    baseUrl,
    tokenAJson.token,
    'tools/call',
    { name: 'cancel_order', arguments: { order_id: orderId, reason: 'Smoke test cancel' } },
    15
  );
  assert(
    (cancelRes.payload.result as { structuredContent?: { effectiveStatus?: string } })?.structuredContent
      ?.effectiveStatus === 'CANCELLED',
    'Expected CANCELLED status'
  );
  console.log('4. All 8 MCP tools, confirmation security, and user isolation verified.');

  // 7. Streaming AI + Multi-step MCP tool call test via /api/chat
  const chatRes = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenAJson.token}`,
    },
    body: JSON.stringify({
      messages: [
        {
          role: 'user',
          content: 'Find spicy vegetarian dishes in Bengaluru under 300 rupees, no peanuts.',
        },
      ],
    }),
  });
  assert(chatRes.ok, `/api/chat failed with ${chatRes.status}`);
  const chatBody = await chatRes.text();
  assert(chatBody.includes('search_restaurants'), 'Expected real search_restaurants MCP tool call in stream');
  assert(chatBody.includes('text-delta'), 'Expected streamed text-delta chunks');
  console.log('5. Streaming AI + real multi-step MCP tool call verified.');

  console.log('ALL LIVE VERIFICATION CHECKS PASSED!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
