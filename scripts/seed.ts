import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

const RestaurantSeedSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  city: z.enum(['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

const DishSeedSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
});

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
    // .env.local optional if variables are already in environment
  }
}

async function main() {
  loadEnvLocalIfPresent();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Configure .env.local before running db:seed.'
    );
  }

  const dataDir = path.resolve(process.cwd(), 'data');
  const rawRestaurants = JSON.parse(
    readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8')
  ) as unknown[];
  const rawDishes = JSON.parse(
    readFileSync(path.join(dataDir, 'dishes.json'), 'utf8')
  ) as unknown[];

  const restaurants = z.array(RestaurantSeedSchema).parse(rawRestaurants);
  const dishes = z.array(DishSeedSchema).parse(rawDishes);

  if (restaurants.length !== 120) {
    throw new Error(`Expected 120 restaurants, got ${restaurants.length}`);
  }
  if (dishes.length !== 3000) {
    throw new Error(`Expected 3000 dishes, got ${dishes.length}`);
  }

  const restaurantIds = new Set(restaurants.map((r) => r.id));
  for (const dish of dishes) {
    if (!restaurantIds.has(dish.restaurant_id)) {
      throw new Error(`Orphan dish ${dish.id} references missing restaurant ${dish.restaurant_id}`);
    }
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  console.log('Seeding 120 restaurants...');
  const { error: restErr } = await supabase
    .from('restaurants')
    .upsert(restaurants, { onConflict: 'id' });
  if (restErr) {
    throw new Error(`Failed seeding restaurants: ${restErr.message}`);
  }

  console.log('Seeding 3,000 dishes in batches of 500...');
  for (let i = 0; i < dishes.length; i += 500) {
    const batch = dishes.slice(i, i + 500);
    const { error: dishErr } = await supabase
      .from('dishes')
      .upsert(batch, { onConflict: 'id' });
    if (dishErr) {
      throw new Error(`Failed seeding dishes batch ${i}: ${dishErr.message}`);
    }
  }

  const [{ count: restCount }, { count: dishCount }] = await Promise.all([
    supabase.from('restaurants').select('id', { count: 'exact', head: true }),
    supabase.from('dishes').select('id', { count: 'exact', head: true }),
  ]);

  console.log(`Seed complete and verified: restaurants=${restCount}, dishes=${dishCount}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
