import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { summarizeOrderHistory } from '@/lib/commerce/order-memory';
import type { DishRow, RestaurantRow } from '@/lib/database/types';

const dataDir = path.resolve(process.cwd(), 'data');
const restaurants = JSON.parse(
  readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8')
) as RestaurantRow[];
const dishes = JSON.parse(
  readFileSync(path.join(dataDir, 'dishes.json'), 'utf8')
) as DishRow[];

const restaurantsById = new Map(restaurants.map((r) => [r.id, r]));
const dishesById = new Map(dishes.map((d) => [d.id, d]));

describe('Past-order preference memory & live safety revalidation', () => {
  it('returns empty history cleanly when user has no prior non-cancelled orders', () => {
    const empty = summarizeOrderHistory({
      orders: [
        {
          id: 'ORD-CANCELLED',
          restaurant_id: 'R001',
          restaurant_name: restaurantsById.get('R001')!.name,
          total_rupees: 343,
          placed_at: '2026-12-25T10:00:00.000Z',
          status: 'CANCELLED',
        },
      ],
      orderItems: [
        { order_id: 'ORD-CANCELLED', dish_id: 'D0001', dish_name: 'Mysore Masala Dosa', quantity: 1 },
      ],
      restaurantsById,
      dishesById,
      profile: { city: 'Bengaluru', diet: 'veg', allergens: [] },
    });

    expect(empty.hasHistory).toBe(false);
    expect(empty.totalOrders).toBe(0);
    expect(empty.safeUsualDishes).toHaveLength(0);
  });

  it('ranks frequent dishes and filters out previously ordered items that conflict with updated allergies', () => {
    const d0001 = dishesById.get('D0001')!; // veg, no allergens
    const peanutDish = dishes.find(
      (d) => d.restaurant_id === 'R001' && d.allergens.includes('peanut')
    )!;
    const r001 = restaurantsById.get('R001')!;

    const memory = summarizeOrderHistory({
      orders: [
        {
          id: 'ORD-1',
          restaurant_id: 'R001',
          restaurant_name: r001.name,
          total_rupees: peanutDish.price,
          placed_at: '2026-12-24T12:00:00.000Z',
          status: 'DELIVERED',
        },
        {
          id: 'ORD-2',
          restaurant_id: 'R001',
          restaurant_name: r001.name,
          total_rupees: d0001.price,
          placed_at: '2026-12-25T12:00:00.000Z',
          status: 'DELIVERED',
        },
      ],
      orderItems: [
        { order_id: 'ORD-1', dish_id: peanutDish.id, dish_name: peanutDish.name, quantity: 1 },
        { order_id: 'ORD-2', dish_id: d0001.id, dish_name: d0001.name, quantity: 2 },
      ],
      restaurantsById,
      dishesById,
      profile: { city: 'Bengaluru', diet: 'veg', allergens: ['peanuts'], maxBudgetRupees: 500 },
    });

    expect(memory.hasHistory).toBe(true);
    expect(memory.totalOrders).toBe(2);
    expect(memory.usualDishes).toHaveLength(2);
    // Peanut dish must be excluded from safeUsualDishes when user's updated profile forbids peanuts!
    expect(memory.safeUsualDishes.map((d) => d.dishId)).toEqual(['D0001']);
  });
});
