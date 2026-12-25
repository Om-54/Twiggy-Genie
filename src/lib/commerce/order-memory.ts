import type { AuthContext } from '@/lib/auth/session';
import type {
  DishRow,
  OrderItemRow,
  OrderRow,
  ProfileRow,
  RestaurantRow,
} from '@/lib/database/types';
import {
  buildDishSafetyPassport,
  type SafetyPassport,
  type UserConstraintProfile,
} from '@/lib/safety-passport';

export interface UsualDishSummary {
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  cuisine: string;
  orderCount: number;
  lastQuantity: number;
  lastOrderedAt: string;
  currentPriceRupees: number;
  safetyPassport: SafetyPassport;
}

export interface UserOrderMemory {
  hasHistory: boolean;
  totalOrders: number;
  averageOrderRupees: number;
  favoriteCuisines: string[];
  usualDishes: UsualDishSummary[];
  safeUsualDishes: UsualDishSummary[];
}

/**
 * Deterministically aggregates actual historical orders and re-validates every
 * remembered dish against the user's CURRENT Safety Profile & live kitchen availability.
 */
export function summarizeOrderHistory(params: {
  orders: ReadonlyArray<Pick<OrderRow, 'id' | 'restaurant_id' | 'restaurant_name' | 'total_rupees' | 'placed_at' | 'status'>>;
  orderItems: ReadonlyArray<Pick<OrderItemRow, 'order_id' | 'dish_id' | 'dish_name' | 'quantity'>>;
  restaurantsById: Map<string, RestaurantRow>;
  dishesById: Map<string, DishRow>;
  profile: UserConstraintProfile;
}): UserOrderMemory {
  const eligibleOrders = params.orders.filter((o) => o.status !== 'CANCELLED');
  if (eligibleOrders.length === 0) {
    return {
      hasHistory: false,
      totalOrders: 0,
      averageOrderRupees: 0,
      favoriteCuisines: [],
      usualDishes: [],
      safeUsualDishes: [],
    };
  }

  const orderById = new Map(eligibleOrders.map((o) => [o.id, o]));
  const cuisineCounts = new Map<string, number>();
  const dishStats = new Map<
    string,
    {
      dishId: string;
      dishName: string;
      restaurantId: string;
      restaurantName: string;
      cuisine: string;
      orderCount: number;
      lastQuantity: number;
      lastOrderedAt: string;
    }
  >();

  let totalSpend = 0;
  for (const order of eligibleOrders) {
    totalSpend += Number(order.total_rupees);
    const rest = params.restaurantsById.get(order.restaurant_id);
    if (rest?.cuisine) {
      cuisineCounts.set(rest.cuisine, (cuisineCounts.get(rest.cuisine) ?? 0) + 1);
    }
  }

  for (const item of params.orderItems) {
    const order = orderById.get(item.order_id);
    if (!order) continue;
    const rest = params.restaurantsById.get(order.restaurant_id);
    const existing = dishStats.get(item.dish_id);
    if (!existing) {
      dishStats.set(item.dish_id, {
        dishId: item.dish_id,
        dishName: item.dish_name,
        restaurantId: order.restaurant_id,
        restaurantName: order.restaurant_name,
        cuisine: rest?.cuisine ?? 'Verified Kitchen',
        orderCount: 1,
        lastQuantity: Number(item.quantity),
        lastOrderedAt: order.placed_at,
      });
    } else {
      existing.orderCount += 1;
      if (order.placed_at > existing.lastOrderedAt) {
        existing.lastOrderedAt = order.placed_at;
        existing.lastQuantity = Number(item.quantity);
      }
    }
  }

  const usualDishes: UsualDishSummary[] = [];
  for (const stat of dishStats.values()) {
    const dish = params.dishesById.get(stat.dishId);
    const restaurant = params.restaurantsById.get(stat.restaurantId);
    if (!dish || !restaurant) continue;

    const safetyPassport = buildDishSafetyPassport({
      dish,
      restaurant,
      profile: params.profile,
      scope: 'search_result',
    });

    usualDishes.push({
      ...stat,
      currentPriceRupees: dish.price,
      safetyPassport,
    });
  }

  usualDishes.sort(
    (a, b) =>
      b.orderCount - a.orderCount || b.lastOrderedAt.localeCompare(a.lastOrderedAt)
  );

  const safeUsualDishes = usualDishes.filter((d) => {
    const withinBudget =
      params.profile.maxBudgetRupees == null ||
      d.currentPriceRupees <= params.profile.maxBudgetRupees;
    return d.safetyPassport.isOrderable && withinBudget;
  });

  const favoriteCuisines = [...cuisineCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([c]) => c)
    .slice(0, 3);

  return {
    hasHistory: true,
    totalOrders: eligibleOrders.length,
    averageOrderRupees: Math.round(totalSpend / eligibleOrders.length),
    favoriteCuisines,
    usualDishes: usualDishes.slice(0, 5),
    safeUsualDishes: safeUsualDishes.slice(0, 3),
  };
}

export async function loadUserOrderMemory(
  auth: AuthContext,
  profile: ProfileRow
): Promise<UserOrderMemory> {
  const { data: orderRows } = await auth.supabase
    .from('orders')
    .select('id, restaurant_id, restaurant_name, total_rupees, placed_at, status')
    .eq('user_id', auth.user.id)
    .order('placed_at', { ascending: false })
    .limit(25);

  const orders = (orderRows ?? []) as Array<
    Pick<OrderRow, 'id' | 'restaurant_id' | 'restaurant_name' | 'total_rupees' | 'placed_at' | 'status'>
  >;
  const activeOrders = orders.filter((o) => o.status !== 'CANCELLED');
  if (activeOrders.length === 0) {
    return {
      hasHistory: false,
      totalOrders: 0,
      averageOrderRupees: 0,
      favoriteCuisines: [],
      usualDishes: [],
      safeUsualDishes: [],
    };
  }

  const orderIds = activeOrders.map((o) => o.id);
  const { data: itemRows } = await auth.supabase
    .from('order_items')
    .select('order_id, dish_id, dish_name, quantity')
    .in('order_id', orderIds);

  const items = (itemRows ?? []) as Array<
    Pick<OrderItemRow, 'order_id' | 'dish_id' | 'dish_name' | 'quantity'>
  >;
  const dishIds = [...new Set(items.map((i) => i.dish_id))];
  const restaurantIds = [...new Set(activeOrders.map((o) => o.restaurant_id))];

  const [{ data: restRows }, { data: dishRows }] = await Promise.all([
    auth.supabase.from('restaurants').select('*').in('id', restaurantIds),
    dishIds.length > 0
      ? auth.supabase.from('dishes').select('*').in('id', dishIds)
      : Promise.resolve({ data: [] }),
  ]);

  const restaurantsById = new Map(
    ((restRows ?? []) as RestaurantRow[]).map((r) => [r.id, r])
  );
  const dishesById = new Map(
    ((dishRows ?? []) as DishRow[]).map((d) => [d.id, d])
  );

  const constraintProfile: UserConstraintProfile = {
    userId: profile.user_id,
    city: profile.city,
    diet: profile.diet,
    allergens: profile.allergens ?? [],
    maxBudgetRupees: profile.default_budget,
    maxEtaMinutes: profile.max_eta_minutes,
    deliveryLat: profile.delivery_lat,
    deliveryLng: profile.delivery_lng,
    spicePreference:
      profile.spice_min !== null || profile.spice_max !== null
        ? { min: profile.spice_min ?? undefined, max: profile.spice_max ?? undefined }
        : null,
  };

  return summarizeOrderHistory({
    orders: activeOrders,
    orderItems: items,
    restaurantsById,
    dishesById,
    profile: constraintProfile,
  });
}
