/**
 * Verifies the live /mcp Streamable HTTP server using the official
 * `@modelcontextprotocol/sdk` Client + StreamableHTTPClientTransport.
 *
 * Usage:
 *   npx tsx scripts/verify-mcp-protocol.ts --base-url http://localhost:3000
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

function loadEnvLocalIfPresent(): void {
  try {
    const content = readFileSync(path.resolve(process.cwd(), '.env.local'), 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (key && !(key in process.env)) process.env[key] = val;
    }
  } catch {
    // Ignore
  }
}

function getBaseUrl(): string {
  const idx = process.argv.indexOf('--base-url');
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1]!.replace(/\/$/, '');
  return (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`MCP PROTOCOL VERIFY FAILED: ${msg}`);
}

async function main() {
  loadEnvLocalIfPresent();
  const baseUrl = getBaseUrl();

  const tokRes = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      diet: 'veg',
      allergens: ['peanuts'],
      city: 'Bengaluru',
      budget: 800,
      label: 'official-sdk-mcp-verify',
    }),
  });
  const tokJson = (await tokRes.json()) as { token?: string; user_id?: string };
  assert(tokRes.ok && tokJson.token, `Failed minting /api/eval/token: ${tokRes.status}`);

  const client = new Client({
    name: 'twiggy-genie-official-sdk-verifier',
    version: '1.0.0',
  });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${tokJson.token}`,
      },
    },
  });

  await client.connect(transport);
  try {
    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name);
    assert(names.length === 8, `Expected 8 tools, got ${names.join(', ')}`);
    console.log('Verified official MCP Client tools/list:', names.join(', '));

    const searchCall = await client.callTool({
      name: 'search_restaurants',
      arguments: { query: 'paneer', max_budget: 400 },
    });
    assert(!searchCall.isError, 'search_restaurants returned error');

    const menuCall = await client.callTool({
      name: 'get_menu',
      arguments: { restaurant_id: 'R001' },
    });
    const menuSc = menuCall.structuredContent as { totalDishes?: number; dishes?: Array<{ dish: { id: string } }> };
    assert(menuSc?.totalDishes === 25, 'Expected 25 dishes on R001');
    assert(menuSc?.dishes?.[0]?.dish?.id === 'D0001', 'Expected D0001 preserved');

    const addCall = await client.callTool({
      name: 'add_to_cart',
      arguments: { action: 'add', dish_id: 'D0001', quantity: 1 },
    });
    assert(!addCall.isError, 'add_to_cart(D0001) failed');

    const viewCall = await client.callTool({ name: 'view_cart', arguments: {} });
    assert((viewCall.structuredContent as { totalRupees?: number })?.totalRupees === 343, 'view_cart total mismatch');

    const previewCall = await client.callTool({ name: 'preview_order', arguments: {} });
    const confId = (previewCall.structuredContent as { confirmation_id?: string })?.confirmation_id;
    assert(typeof confId === 'string', 'preview_order missing confirmation_id');

    const placeCall = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: confId },
    });
    const orderId = (placeCall.structuredContent as { order?: { id?: string } })?.order?.id;
    assert(typeof orderId === 'string' && orderId.startsWith('ORD-'), 'place_order missing ORD- id');

    const trackCall = await client.callTool({
      name: 'track_order',
      arguments: { order_id: orderId },
    });
    assert((trackCall.structuredContent as { effectiveStatus?: string })?.effectiveStatus === 'PLACED', 'track_order mismatch');

    const cancelCall = await client.callTool({
      name: 'cancel_order',
      arguments: { order_id: orderId, reason: 'Official MCP SDK verifier' },
    });
    assert((cancelCall.structuredContent as { effectiveStatus?: string })?.effectiveStatus === 'CANCELLED', 'cancel_order mismatch');

    console.log(`ALL 8 TOOLS VERIFIED OVER OFFICIAL @modelcontextprotocol/sdk Client (${orderId} -> CANCELLED)`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
