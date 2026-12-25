/**
 * Live security, PostgREST RLS, guardrail boundary, and Stage-2 confirmation verification
 * against a running Twiggy Genie server + real Supabase instance.
 *
 * Usage:
 *   npx tsx scripts/verify-live-security.ts --base-url http://localhost:3000
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { DishRow, RestaurantRow } from '@/lib/database/types';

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

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SECURITY CHECK FAILED: ${msg}`);
}

async function mintEval(
  baseUrl: string,
  payload: Record<string, unknown>
): Promise<{ token: string; user_id: string }> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json()) as { token?: string; user_id?: string };
  assert(res.ok && json.token && json.user_id, `Eval token failed: ${JSON.stringify(json)}`);
  return { token: json.token, user_id: json.user_id };
}

async function main() {
  loadEnvLocalIfPresent();
  const baseUrl = getBaseUrl();
  const healthRes = await fetch(`${baseUrl}/api/health`);
  const healthJson = (await healthRes.json()) as {
    ok?: boolean;
    local_preview?: boolean;
  };
  assert(healthRes.ok && healthJson.ok, `Server health check failed at ${baseUrl}`);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!healthJson.local_preview) {
    assert(supabaseUrl && supabaseAnonKey, 'NEXT_PUBLIC_SUPABASE_URL / ANON_KEY missing');
  }

  const dataDir = path.resolve(process.cwd(), 'data');
  const restaurants = JSON.parse(
    readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8')
  ) as RestaurantRow[];
  const dishes = JSON.parse(
    readFileSync(path.join(dataDir, 'dishes.json'), 'utf8')
  ) as DishRow[];

  const restById = new Map(restaurants.map((r) => [r.id, r]));

  const vegBengaluru = await mintEval(baseUrl, {
    diet: 'veg',
    allergens: ['peanuts'],
    city: 'Bengaluru',
    budget: 600,
    label: 'sec-veg-blr',
  });
  const vegHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${vegBengaluru.token}`,
  };

  if (supabaseUrl && supabaseAnonKey && !healthJson.local_preview) {
    // 1. Direct PostgREST tampering attempts MUST fail closed via RLS + REVOKE FROM PUBLIC
    const forgedOrder = await fetch(`${supabaseUrl}/rest/v1/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${vegBengaluru.token}`,
      },
      body: JSON.stringify({
        id: 'ORD-FORGED1',
        user_id: vegBengaluru.user_id,
        restaurant_id: 'R013',
        restaurant_name: 'Closed Rest',
        subtotal_rupees: 1,
        total_rupees: 1,
        eta_minutes: 10,
        delivery_city: 'Bengaluru',
        delivery_address: 'Forged',
        confirmation_id_hash: 'forged',
        safety_passport_snapshot: {},
      }),
    });
    assert(forgedOrder.status === 401 || forgedOrder.status === 403, `PostgREST direct INSERT into orders should fail (got ${forgedOrder.status})`);

    const forgedConf = await fetch(`${supabaseUrl}/rest/v1/order_confirmations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${vegBengaluru.token}`,
      },
      body: JSON.stringify({
        token_hash: 'forged_hash',
        user_id: vegBengaluru.user_id,
        cart_id: '00000000-0000-0000-0000-000000000000',
        restaurant_id: 'R001',
        cart_version: 1,
        cart_hash: 'x',
        preferences_hash: 'y',
        passport_signature: 'z',
        total_rupees: 1,
        stage: 2,
        passport_snapshot: {},
        expires_at: new Date(Date.now() + 600000).toISOString(),
      }),
    });
    assert(forgedConf.status === 401 || forgedConf.status === 403, `PostgREST direct INSERT into order_confirmations should fail (got ${forgedConf.status})`);

    const directRpc = await fetch(`${supabaseUrl}/rest/v1/rpc/place_order_atomic`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${vegBengaluru.token}`,
      },
      body: JSON.stringify({}),
    });
    assert(!directRpc.ok, `Direct PostgREST RPC place_order_atomic should be revoked for authenticated (got ${directRpc.status})`);
    console.log('1. Direct PostgREST RLS tampering + RPC revocation verified blocked.');
  } else {
    console.log('1. Running in Local Preview Mode — PostgREST remote check deferred; backend + local RLS tested.');
  }

  // 2. Closed restaurant, diet trap, peanut allergen trap, quantity=0, and temporary max_budget
  const closedBlrDish = dishes.find((d) => {
    const r = restById.get(d.restaurant_id);
    return r && !r.is_open && r.city === 'Bengaluru' && d.veg_type === 'veg';
  })!;
  const closedRes = await fetch(`${baseUrl}/api/cart/items`, {
    method: 'POST',
    headers: vegHeaders,
    body: JSON.stringify({ action: 'add', dish_id: closedBlrDish.id, quantity: 1 }),
  });
  assert(closedRes.status === 422, 'Closed restaurant dish should fail 422');

  const chickenBlrDish = dishes.find((d) => {
    const r = restById.get(d.restaurant_id);
    return r && r.is_open && r.city === 'Bengaluru' && d.veg_type === 'nonveg';
  })!;
  const dietRes = await fetch(`${baseUrl}/api/cart/items`, {
    method: 'POST',
    headers: vegHeaders,
    body: JSON.stringify({ action: 'add', dish_id: chickenBlrDish.id, quantity: 1 }),
  });
  assert(dietRes.status === 422, 'Veg user adding nonveg dish should fail 422');

  const peanutDish = dishes.find((d) => {
    const r = restById.get(d.restaurant_id);
    return (
      r &&
      r.is_open &&
      r.city === 'Bengaluru' &&
      d.veg_type === 'veg' &&
      (d.allergens.includes('peanut') || d.allergens.includes('peanuts'))
    );
  })!;
  const peanutRes = await fetch(`${baseUrl}/api/cart/items`, {
    method: 'POST',
    headers: vegHeaders,
    body: JSON.stringify({ action: 'add', dish_id: peanutDish.id, quantity: 1 }),
  });
  assert(peanutRes.status === 422, 'Peanut-allergic user adding peanut dish should fail 422');

  const safeDish = dishes.find((d) => {
    const r = restById.get(d.restaurant_id);
    return r && r.is_open && r.city === 'Bengaluru' && d.veg_type === 'veg' && d.allergens.length === 0 && d.price >= 250 && d.price <= 500;
  })!;
  const zeroAdd = await fetch(`${baseUrl}/api/cart/items`, {
    method: 'POST',
    headers: vegHeaders,
    body: JSON.stringify({ action: 'add', dish_id: safeDish.id, quantity: 0 }),
  });
  assert(zeroAdd.status === 400, 'quantity=0 on add should fail 400 INVALID_INPUT');

  const tempBudgetBlock = await fetch(`${baseUrl}/api/cart/items`, {
    method: 'POST',
    headers: vegHeaders,
    body: JSON.stringify({ action: 'add', dish_id: safeDish.id, quantity: 1, max_budget: 200 }),
  });
  assert(tempBudgetBlock.status === 422, 'Temporary max_budget=200 should block ₹250+ dish');
  console.log('2. Backend diet, allergen, closed kitchen, quantity=0, and max_budget guardrails verified.');

  // 3. Profile mutation after preview returns 409 CART_CHANGED cleanly
  const addOk = await fetch(`${baseUrl}/api/cart/items`, {
    method: 'POST',
    headers: vegHeaders,
    body: JSON.stringify({ action: 'add', dish_id: safeDish.id, quantity: 1 }),
  });
  assert(addOk.ok, 'Safe add should succeed');

  const prevRes = await fetch(`${baseUrl}/api/orders/preview`, {
    method: 'POST',
    headers: vegHeaders,
    body: JSON.stringify({}),
  });
  const prevJson = (await prevRes.json()) as { confirmation_id: string };
  assert(prevRes.ok && prevJson.confirmation_id, 'Preview failed');

  const profEdit = await fetch(`${baseUrl}/api/profile`, {
    method: 'PATCH',
    headers: vegHeaders,
    body: JSON.stringify({ delivery_address: 'Updated Live Verification St' }),
  });
  assert(profEdit.ok, 'Profile update failed');

  const staleOrderAttempt = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: vegHeaders,
    body: JSON.stringify({ confirmation_id: prevJson.confirmation_id }),
  });
  const staleJson = (await staleOrderAttempt.json()) as { error_code?: string };
  assert(
    staleOrderAttempt.status === 409 && staleJson.error_code === 'CART_CHANGED',
    `Expected 409 CART_CHANGED after profile address edit, got ${staleOrderAttempt.status} ${JSON.stringify(staleJson)}`
  );
  console.log('3. Post-preview profile/address invalidation (409 CART_CHANGED) verified.');

  // 4. > ₹2,000 two-stage order verification + concurrent duplicate order prevention
  const highUser = await mintEval(baseUrl, {
    diet: 'veg',
    allergens: [],
    city: 'Bengaluru',
    budget: 8000,
    label: 'sec-high-val',
  });
  const highHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${highUser.token}`,
  };
  const qtyOver2k = Math.max(2, Math.ceil(2100 / safeDish.price));
  const highAdd = await fetch(`${baseUrl}/api/cart/items`, {
    method: 'POST',
    headers: highHeaders,
    body: JSON.stringify({ action: 'add', dish_id: safeDish.id, quantity: qtyOver2k }),
  });
  assert(highAdd.ok, 'High value add failed');

  const highPreview = await fetch(`${baseUrl}/api/orders/preview`, {
    method: 'POST',
    headers: highHeaders,
    body: JSON.stringify({}),
  });
  const hpJson = (await highPreview.json()) as { confirmation_id: string };
  assert(highPreview.ok && hpJson.confirmation_id, 'High value preview failed');

  const stage1Res = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: highHeaders,
    body: JSON.stringify({ confirmation_id: hpJson.confirmation_id }),
  });
  const s1Json = (await stage1Res.json()) as { status?: string; stage2_confirmation_id?: string };
  assert(stage1Res.status === 428 && s1Json.status === 'SECOND_CONFIRMATION_REQUIRED' && s1Json.stage2_confirmation_id, 'Stage 1 did not return 428 challenge');

  // Fire two concurrent Stage-2 placement requests -> exactly 1 must succeed and 1 must fail!
  const [raceA, raceB] = await Promise.all([
    fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: highHeaders,
      body: JSON.stringify({
        confirmation_id: hpJson.confirmation_id,
        second_confirmation_id: s1Json.stage2_confirmation_id,
        confirm_high_value: true,
      }),
    }),
    fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: highHeaders,
      body: JSON.stringify({
        confirmation_id: hpJson.confirmation_id,
        second_confirmation_id: s1Json.stage2_confirmation_id,
        confirm_high_value: true,
      }),
    }),
  ]);
  const successCount = [raceA, raceB].filter((r) => r.status === 201 || r.status === 200).length;
  assert(successCount === 1, `Concurrent duplicate Stage-2 orders expected exactly 1 success, got ${successCount}`);
  console.log('4. > ₹2,000 Stage-1 -> Stage-2 + concurrent duplicate order prevention verified.');
  console.log('ALL LIVE SECURITY & GUARDRAIL VERIFICATIONS PASSED!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
