import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const dataDir = path.join(rootDir, 'data');
const previewDir = path.join(rootDir, '.local-preview');
const storePath = path.join(previewDir, 'store.json');

const majorNode = Number(process.versions.node.split('.')[0]);
if (majorNode < 22) {
  console.error(`Node.js >= 22 is required (detected v${process.versions.node}).`);
  process.exit(1);
}

const restaurants = JSON.parse(readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8'));
const dishes = JSON.parse(readFileSync(path.join(dataDir, 'dishes.json'), 'utf8'));
const intents = JSON.parse(readFileSync(path.join(dataDir, 'intents.json'), 'utf8'));

if (!Array.isArray(restaurants) || restaurants.length !== 120) {
  throw new Error(`Expected 120 restaurants in data/restaurants.json, got ${restaurants?.length}`);
}
if (!Array.isArray(dishes) || dishes.length !== 3000) {
  throw new Error(`Expected 3000 dishes in data/dishes.json, got ${dishes?.length}`);
}
if (!Array.isArray(intents) || intents.length !== 40) {
  throw new Error(`Expected 40 intents in data/intents.json, got ${intents?.length}`);
}

const resetRequested = process.argv.includes('--reset');
if (!existsSync(previewDir)) {
  mkdirSync(previewDir, { recursive: true });
}

if (resetRequested || !existsSync(storePath)) {
  const nowIso = new Date().toISOString();
  const initialStore = {
    users: [
      {
        id: '00000000-0000-4000-8000-000000000001',
        email: 'omprakash@twiggy-local.test',
        passwordHash: createHash('sha256')
          .update('twiggy-local:twiggy-local-demo')
          .digest('hex'),
        user_metadata: {
          name: 'Omprakash',
          city: 'Pune',
          diet: 'veg',
          is_eval: false,
        },
        created_at: nowIso,
      },
    ],
    profiles: [
      {
        user_id: '00000000-0000-4000-8000-000000000001',
        name: 'Omprakash',
        email: 'omprakash@twiggy-local.test',
        delivery_address: 'FC Road, Pune',
        city: 'Pune',
        diet: 'veg',
        allergens: ['peanut'],
        default_budget: 500,
        max_eta_minutes: null,
        spice_min: null,
        spice_max: null,
        delivery_lat: null,
        delivery_lng: null,
        is_eval: false,
        created_at: nowIso,
        updated_at: nowIso,
      },
    ],
    carts: [],
    cart_items: [],
    order_confirmations: [],
    orders: [],
    order_items: [],
    order_status_events: [],
    conversations: [],
    messages: [],
    tool_audit_logs: [],
    eval_rate_limits: [],
  };

  writeFileSync(storePath, JSON.stringify(initialStore, null, 2), { mode: 0o600 });
  console.log(
    `${resetRequested ? 'Reset' : 'Initialized'} isolated local preview store at .local-preview/store.json`
  );
} else {
  console.log('Existing .local-preview/store.json preserved (pass --reset to reset demo data).');
}

console.log(
  `Verified dataset: ${restaurants.length} restaurants, ${dishes.length} dishes, ${intents.length} intents.`
);
console.log('Demo profile ready: Omprakash (omprakash@twiggy-local.test • Pune • veg • peanut • ₹500).');
