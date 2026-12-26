import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthContext } from '@/lib/auth/session';
import {
  createSupabaseAdminClient,
  createSupabaseAnonClient,
  hasPrivilegedDbAccess,
} from '@/lib/database/supabase';
import type {
  CartItemRow,
  CartRow,
  CityName,
  DietaryMode,
  DishRow,
  OrderItemRow,
  OrderRow,
  OrderStatus,
  OrderStatusEventRow,
  ProfileRow,
  RestaurantRow,
} from '@/lib/database/types';
import { CommerceError, type CanonicalErrorCode } from '@/lib/guardrails/errors';
import { toSafeRestaurantProjection } from '@/lib/guardrails/sanitizer';
import {
  buildCartSafetyPassport,
  buildDishSafetyPassport,
  computeCartHash,
  computeDishEta,
  evaluateAllergens,
  isDietCompatible,
  type UserConstraintProfile,
} from '@/lib/safety-passport';
import { normalizeCuisineOrInferFromQuery, runSmartRescue } from '@/lib/smart-rescue';
import {
  HIGH_VALUE_THRESHOLD_RUPEES,
  hashConfirmationToken,
  mintConfirmationToken,
  verifyConfirmationTokenSignature,
  type ConfirmationTokenClaims,
} from './confirmations';
import {
  buildMissingLifecycleMilestones,
  computeEffectiveOrderStatus,
  isOrderCancellable,
  nextDemoStage,
} from './order-lifecycle';
import type {
  CartViewItem,
  CartViewResponse,
  OrderPreviewResponse,
  OrderTrackingResponse,
  RestaurantMenuResponse,
  SearchDishMatch,
  SearchRestaurantMatch,
  SearchRestaurantsParams,
  SearchRestaurantsResponse,
  SecondStageChallengeResponse,
} from './types';

export const SIMULATED_ORDER_NOTICE =
  'SIMULATED ORDER — DEMO MODE: No real payment was charged and no real delivery was dispatched.';

const DIET_STRICTNESS_RANK: Record<DietaryMode, number> = {
  jain: 3,
  veg: 2,
  eggetarian: 1,
  nonveg: 0,
};

function getPrivilegedDbClient(auth: AuthContext): SupabaseClient {
  return hasPrivilegedDbAccess() ? createSupabaseAdminClient() : auth.supabase;
}

function assertDbWriteOk(
  error: { message: string } | null | undefined,
  operation: string
): void {
  if (error) {
    throw new CommerceError('INVALID_INPUT', `${operation}: ${error.message}`, 500);
  }
}

export function resolveMinBudget(
  ...candidates: Array<number | null | undefined>
): number | null {
  const valid = candidates.filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
  );
  if (valid.length === 0) return null;
  return Math.min(...valid);
}

/**
 * Resolves the budget limit governing an active cart mutation or preview.
 * - Explicit caller/conversation `maxBudget` caps always tighten strictly against profile budget.
 * - Otherwise, if an explicit `approve_budget_override` previously raised `cartActiveBudget`
 *   above `profileDefaultBudget` on this specific cart, respect that user-approved ceiling
 *   across cart updates and checkout preview until the cart empties or profile updates.
 */
export function resolveEffectiveCartBudget(
  profileDefaultBudget: number | null,
  cartActiveBudget: number | null | undefined,
  explicitMaxBudget?: number | null
): number | null {
  if (explicitMaxBudget !== undefined && explicitMaxBudget !== null) {
    return resolveMinBudget(profileDefaultBudget, cartActiveBudget ?? null, explicitMaxBudget);
  }
  if (
    cartActiveBudget !== undefined &&
    cartActiveBudget !== null &&
    profileDefaultBudget !== null &&
    cartActiveBudget > profileDefaultBudget
  ) {
    return cartActiveBudget;
  }
  return resolveMinBudget(profileDefaultBudget, cartActiveBudget ?? null);
}

export function assertValidCartMutationInput(input: {
  action: 'add' | 'set_quantity' | 'remove' | 'swap';
  quantity: number;
}): void {
  if ((input.action === 'add' || input.action === 'swap') && input.quantity === 0) {
    throw new CommerceError(
      'INVALID_INPUT',
      `Quantity must be at least 1 when action="${input.action}". Use action="remove" or action="set_quantity" with quantity=0 to remove an item.`,
      400
    );
  }
}

export function assertMatchingConfirmationClaims(
  claims1: ConfirmationTokenClaims,
  claims2: ConfirmationTokenClaims | null,
  authenticatedUserId: string
): ConfirmationTokenClaims {
  if (claims1.userId !== authenticatedUserId) {
    throw new CommerceError(
      'INVALID_CONFIRMATION',
      'Confirmation ID does not belong to the authenticated user.',
      403
    );
  }

  if (!claims2) {
    return claims1;
  }

  if (claims2.userId !== authenticatedUserId) {
    throw new CommerceError(
      'INVALID_CONFIRMATION',
      'Stage-2 confirmation ID does not belong to the authenticated user.',
      403
    );
  }

  if (
    claims2.stage !== 2 ||
    claims1.stage !== 1 ||
    claims2.cartId !== claims1.cartId ||
    claims2.cartHash !== claims1.cartHash
  ) {
    throw new CommerceError(
      'INVALID_CONFIRMATION',
      'Stage-1 and Stage-2 confirmation IDs do not match the same verified preview.',
      403
    );
  }

  return claims2;
}

/**
 * Allows tightening a user's dietary preference for a single search (e.g. nonveg -> veg),
 * while NEVER relaxing a stricter persisted restriction (e.g. jain -> veg or veg -> nonveg).
 */
export function tightenDietMode(
  persistedDiet: DietaryMode,
  requestedDiet?: DietaryMode
): DietaryMode {
  if (!requestedDiet) return persistedDiet;
  return DIET_STRICTNESS_RANK[requestedDiet] >= DIET_STRICTNESS_RANK[persistedDiet]
    ? requestedDiet
    : persistedDiet;
}

export function profileRowToConstraintProfile(
  profile: ProfileRow,
  overrides?: {
    diet?: DietaryMode;
    extraAllergens?: string[];
    maxBudgetRupees?: number | null;
    maxEtaMinutes?: number | null;
    minSpiceLevel?: number | null;
    maxSpiceLevel?: number | null;
  }
): UserConstraintProfile {
  const effectiveDiet = tightenDietMode(profile.diet, overrides?.diet);
  const combinedAllergens = [
    ...new Set([...(profile.allergens ?? []), ...(overrides?.extraAllergens ?? [])]),
  ];

  const effectiveBudget =
    overrides?.maxBudgetRupees !== undefined
      ? profile.default_budget !== null && overrides.maxBudgetRupees !== null
        ? Math.min(profile.default_budget, overrides.maxBudgetRupees)
        : overrides.maxBudgetRupees
      : profile.default_budget;

  const effectiveEta =
    overrides?.maxEtaMinutes !== undefined
      ? profile.max_eta_minutes !== null && overrides.maxEtaMinutes !== null
        ? Math.min(profile.max_eta_minutes, overrides.maxEtaMinutes)
        : overrides.maxEtaMinutes
      : profile.max_eta_minutes;

  const minSpice = overrides?.minSpiceLevel ?? profile.spice_min ?? undefined;
  const maxSpice = overrides?.maxSpiceLevel ?? profile.spice_max ?? undefined;

  return {
    userId: profile.user_id,
    city: profile.city,
    diet: effectiveDiet,
    allergens: combinedAllergens,
    maxBudgetRupees: effectiveBudget,
    maxEtaMinutes: effectiveEta,
    deliveryLat: profile.delivery_lat,
    deliveryLng: profile.delivery_lng,
    spicePreference:
      minSpice !== undefined || maxSpice !== undefined
        ? { min: minSpice, max: maxSpice }
        : null,
  };
}

export async function loadOrCreateUserProfile(auth: AuthContext): Promise<ProfileRow> {
  const { data, error } = await auth.supabase
    .from('profiles')
    .select('*')
    .eq('user_id', auth.user.id)
    .maybeSingle();

  if (error) {
    throw new CommerceError('INVALID_INPUT', `Failed loading profile: ${error.message}`, 500);
  }

  if (data) {
    return data as ProfileRow;
  }

  const fallback: Omit<ProfileRow, 'created_at' | 'updated_at'> = {
    user_id: auth.user.id,
    name:
      (auth.user.user_metadata?.name as string | undefined) ??
      auth.user.email?.split('@')[0] ??
      'User',
    email: auth.user.email ?? '',
    delivery_address: 'Bengaluru City Center',
    city: 'Bengaluru',
    diet: 'veg',
    allergens: [],
    default_budget: null,
    max_eta_minutes: null,
    spice_min: null,
    spice_max: null,
    delivery_lat: null,
    delivery_lng: null,
    is_eval: false,
  };

  const { data: inserted, error: insertErr } = await auth.supabase
    .from('profiles')
    .upsert(fallback, { onConflict: 'user_id' })
    .select('*')
    .single();

  if (insertErr || !inserted) {
    throw new CommerceError('INVALID_INPUT', 'Unable to initialize user profile.', 500);
  }

  return inserted as ProfileRow;
}

async function fetchCityCatalog(
  supabase: SupabaseClient,
  city: CityName
): Promise<{ restaurants: RestaurantRow[]; dishes: DishRow[] }> {
  const { data: restData, error: restErr } = await supabase
    .from('restaurants')
    .select('*')
    .eq('city', city)
    .order('id', { ascending: true });

  if (restErr) {
    throw new CommerceError('INVALID_INPUT', `Failed loading restaurants: ${restErr.message}`, 500);
  }

  const restaurants = (restData ?? []) as RestaurantRow[];
  if (restaurants.length === 0) {
    return { restaurants: [], dishes: [] };
  }

  const restaurantIds = restaurants.map((r) => r.id);
  const { data: dishData, error: dishErr } = await supabase
    .from('dishes')
    .select('*')
    .in('restaurant_id', restaurantIds)
    .order('id', { ascending: true });

  if (dishErr) {
    throw new CommerceError('INVALID_INPUT', `Failed loading dishes: ${dishErr.message}`, 500);
  }

  return {
    restaurants,
    dishes: (dishData ?? []) as DishRow[],
  };
}

export async function searchRestaurantsAndDishes(
  auth: AuthContext | null,
  params: SearchRestaurantsParams & {
    diet?: DietaryMode;
    excludeAllergens?: string[];
    allowCrossCityBrowse?: boolean;
  }
): Promise<SearchRestaurantsResponse> {
  const supabase = auth ? auth.supabase : createSupabaseAnonClient();
  let baseProfile: ProfileRow | null = null;
  if (auth) {
    baseProfile = await loadOrCreateUserProfile(auth);
  }

  const effectiveCity: CityName =
    auth && !params.allowCrossCityBrowse
      ? baseProfile!.city
      : params.city ?? baseProfile?.city ?? 'Bengaluru';

  const constraintProfile: UserConstraintProfile = baseProfile
    ? profileRowToConstraintProfile(baseProfile, {
        diet: params.diet,
        extraAllergens: params.excludeAllergens,
        maxBudgetRupees: params.maxBudgetRupees,
        maxEtaMinutes: params.maxEtaMinutes,
        minSpiceLevel: params.minSpiceLevel,
        maxSpiceLevel: params.maxSpiceLevel,
      })
    : {
        city: effectiveCity,
        diet: params.diet ?? 'veg',
        allergens: params.excludeAllergens ?? [],
        maxBudgetRupees: params.maxBudgetRupees ?? null,
        maxEtaMinutes: params.maxEtaMinutes ?? null,
        deliveryLat: null,
        deliveryLng: null,
        spicePreference:
          params.minSpiceLevel !== undefined || params.maxSpiceLevel !== undefined
            ? { min: params.minSpiceLevel, max: params.maxSpiceLevel }
            : null,
      };

  const { restaurants, dishes } = await fetchCityCatalog(supabase, effectiveCity);
  const dishesByRestaurant = new Map<string, DishRow[]>();
  for (const dish of dishes) {
    const arr = dishesByRestaurant.get(dish.restaurant_id);
    if (arr) arr.push(dish);
    else dishesByRestaurant.set(dish.restaurant_id, [dish]);
  }

  const rawQueryLower = params.query?.trim().toLowerCase() ?? '';
  const queryNoiseWords = new Set([
    'breakfast',
    'lunch',
    'dinner',
    'supper',
    'snacks',
    'snack',
    'meal',
    'meals',
    'food',
    'foods',
    'dish',
    'dishes',
    'veg',
    'vegetarian',
    'jain',
    'eggetarian',
    'nonveg',
    'non-veg',
    'light',
    'spicy',
    'hot',
    'mild',
    'something',
    'nice',
    'anything',
    'recommend',
    'recommendations',
    'options',
    'please',
    'order',
  ]);
  const queryTokens = rawQueryLower
    .replace(/₹/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const queryOnlyNoise =
    queryTokens.length > 0 && queryTokens.every((t) => queryNoiseWords.has(t));
  const queryLower = queryOnlyNoise ? '' : rawQueryLower;
  const inferredMinSpice =
    params.minSpiceLevel ??
    (queryTokens.includes('spicy') || queryTokens.includes('hot') ? 3 : undefined);

  const rawCuisineLower = params.cuisine?.trim().toLowerCase() ?? '';
  const inferredCuisine = params.cuisine ? normalizeCuisineOrInferFromQuery(params.cuisine) : null;
  const nonCuisineDescriptors = new Set([
    'breakfast',
    'lunch',
    'dinner',
    'supper',
    'snacks',
    'snack',
    'meal',
    'meals',
    'food',
    'veg',
    'vegetarian',
    'jain',
    'eggetarian',
    'nonveg',
    'non-veg',
    'spicy',
    'light',
    'quick',
    'fast',
    'indian',
  ]);
  const normalizedParamCuisine = inferredCuisine
    ? inferredCuisine
    : rawCuisineLower && nonCuisineDescriptors.has(rawCuisineLower)
      ? ''
      : params.cuisine?.trim() ?? '';
  const cuisineLower = normalizedParamCuisine.toLowerCase();
  const effectiveJainOnly =
    Boolean(params.jainOnly) || rawCuisineLower === 'jain' || queryTokens.includes('jain');
  const openOnly = params.openOnly ?? true;

  const effectiveProfile: UserConstraintProfile = effectiveJainOnly
    ? {
        ...constraintProfile,
        diet: tightenDietMode(constraintProfile.diet, 'jain'),
        spicePreference:
          inferredMinSpice !== undefined || constraintProfile.spicePreference?.max !== undefined
            ? {
                min: inferredMinSpice ?? constraintProfile.spicePreference?.min,
                max: constraintProfile.spicePreference?.max,
              }
            : null,
      }
    : inferredMinSpice !== undefined && params.minSpiceLevel === undefined
      ? {
          ...constraintProfile,
          spicePreference: {
            min: inferredMinSpice,
            max: constraintProfile.spicePreference?.max,
          },
        }
      : constraintProfile;

  const restaurantMatches: SearchRestaurantMatch[] = [];
  const allMatchedDishes: SearchDishMatch[] = [];

  for (const restaurant of restaurants) {
    if (openOnly && !restaurant.is_open) continue;
    if (params.maxPriceBand !== undefined && restaurant.price_band > params.maxPriceBand) continue;
    if (params.minRating !== undefined && Number(restaurant.rating) < params.minRating) continue;
    if (cuisineLower && restaurant.cuisine.toLowerCase() !== cuisineLower) continue;

    const restDishes = dishesByRestaurant.get(restaurant.id) ?? [];
    const safeProj = toSafeRestaurantProjection(restaurant);

    const restaurantNameMatches =
      queryLower.length > 0 &&
      (restaurant.name.toLowerCase().includes(queryLower) ||
        restaurant.cuisine.toLowerCase().includes(queryLower));

    const matchingDishesForRest: SearchDishMatch[] = [];
    for (const dish of restDishes) {
      if (effectiveJainOnly && !dish.jain_friendly) continue;
      if (inferredMinSpice !== undefined && dish.spice_level < inferredMinSpice) continue;
      if (params.maxSpiceLevel !== undefined && dish.spice_level > params.maxSpiceLevel) continue;

      if (
        queryLower.length > 0 &&
        !restaurantNameMatches &&
        !dish.name.toLowerCase().includes(queryLower)
      ) {
        continue;
      }

      const passport = buildDishSafetyPassport({
        dish,
        restaurant,
        profile: effectiveProfile,
        scope: 'search_result',
      });

      const withinBudget =
        effectiveProfile.maxBudgetRupees == null ||
        dish.price <= effectiveProfile.maxBudgetRupees;
      const withinEta =
        effectiveProfile.maxEtaMinutes == null ||
        passport.eta.totalEtaMinutes <= effectiveProfile.maxEtaMinutes;

      if (passport.isOrderable && withinBudget && withinEta) {
        matchingDishesForRest.push({ dish, restaurant: safeProj, safetyPassport: passport });
      }
    }

    if (matchingDishesForRest.length === 0) continue;

    matchingDishesForRest.sort(
      (a, b) =>
        Number(b.dish.rating) - Number(a.dish.rating) ||
        a.safetyPassport.eta.totalEtaMinutes - b.safetyPassport.eta.totalEtaMinutes ||
        a.dish.price - b.dish.price
    );

    const sample = matchingDishesForRest[0]!;
    restaurantMatches.push({
      restaurant: safeProj,
      distanceKm: sample.safetyPassport.eta.distanceKm,
      estimatedTravelMinutes:
        sample.safetyPassport.eta.travelMinutes + sample.safetyPassport.eta.dispatchBufferMinutes,
      compatibleDishCount: matchingDishesForRest.length,
      sampleCompatibleDishes: matchingDishesForRest.slice(0, 3),
    });

    allMatchedDishes.push(...matchingDishesForRest);
  }

  allMatchedDishes.sort(
    (a, b) =>
      Number(b.dish.rating) - Number(a.dish.rating) ||
      a.safetyPassport.eta.totalEtaMinutes - b.safetyPassport.eta.totalEtaMinutes ||
      a.dish.price - b.dish.price
  );

  restaurantMatches.sort(
    (a, b) =>
      Number(b.restaurant.rating) - Number(a.restaurant.rating) ||
      a.distanceKm - b.distanceKm
  );

  const limit = Math.min(Math.max(params.limit ?? 12, 1), 30);

  let smartRescue = null;
  if (allMatchedDishes.length === 0) {
    // Check if the query specifically named an unavailable cuisine or allergen-blocked dish
    const requestedDishName = queryLower || null;
    smartRescue = runSmartRescue({
      restaurants,
      dishes,
      profile: effectiveProfile,
      flexible: {
        maxBudgetRupees: effectiveProfile.maxBudgetRupees ?? null,
        maxEtaMinutes: effectiveProfile.maxEtaMinutes ?? null,
        preferredCuisine: normalizedParamCuisine || null,
        minSpiceLevel: inferredMinSpice ?? null,
        maxSpiceLevel: params.maxSpiceLevel ?? null,
        requestedDishName,
      },
    });
  }

  return {
    city: effectiveCity,
    totalRestaurantsMatched: restaurantMatches.length,
    restaurants: restaurantMatches.slice(0, limit),
    topMatchingDishes: allMatchedDishes.slice(0, limit),
    smartRescue,
  };
}

export async function getRestaurantMenu(
  auth: AuthContext | null,
  restaurantId: string,
  filters?: {
    compatibleOnly?: boolean;
    diet?: DietaryMode;
    maxPrice?: number;
    maxSpice?: number;
    minSpice?: number;
    query?: string;
  }
): Promise<RestaurantMenuResponse> {
  const supabase = auth ? auth.supabase : createSupabaseAnonClient();
  const baseProfile = auth ? await loadOrCreateUserProfile(auth) : null;

  const { data: restData, error: restErr } = await supabase
    .from('restaurants')
    .select('*')
    .eq('id', restaurantId)
    .maybeSingle();

  if (restErr) {
    throw new CommerceError('INVALID_INPUT', `Failed loading restaurant: ${restErr.message}`, 500);
  }
  if (!restData) {
    throw new CommerceError('INVALID_INPUT', `Restaurant ${restaurantId} not found.`, 404);
  }

  const restaurant = restData as RestaurantRow;
  const constraintProfile: UserConstraintProfile = baseProfile
    ? profileRowToConstraintProfile(baseProfile, {
        diet: filters?.diet,
        maxBudgetRupees: filters?.maxPrice,
        minSpiceLevel: filters?.minSpice,
        maxSpiceLevel: filters?.maxSpice,
      })
    : {
        city: restaurant.city,
        diet: filters?.diet ?? 'veg',
        allergens: [],
        maxBudgetRupees: filters?.maxPrice ?? null,
        maxEtaMinutes: null,
        deliveryLat: null,
        deliveryLng: null,
      };

  const { data: dishData, error: dishErr } = await supabase
    .from('dishes')
    .select('*')
    .eq('restaurant_id', restaurant.id)
    .order('id', { ascending: true });

  if (dishErr) {
    throw new CommerceError('INVALID_INPUT', `Failed loading menu: ${dishErr.message}`, 500);
  }

  const dishes = (dishData ?? []) as DishRow[];
  const queryLower = filters?.query?.trim().toLowerCase() ?? '';
  const items = [];

  for (const dish of dishes) {
    if (queryLower && !dish.name.toLowerCase().includes(queryLower)) continue;
    if (filters?.maxPrice !== undefined && dish.price > filters.maxPrice) continue;
    if (filters?.minSpice !== undefined && dish.spice_level < filters.minSpice) continue;
    if (filters?.maxSpice !== undefined && dish.spice_level > filters.maxSpice) continue;

    const passport = buildDishSafetyPassport({
      dish,
      restaurant,
      profile: constraintProfile,
      scope: 'dish',
    });

    if (filters?.compatibleOnly && !passport.isOrderable) continue;
    items.push({ dish, safetyPassport: passport });
  }

  const compatibleCount = items.filter((item) => item.safetyPassport.isOrderable).length;
  const referenceDish: DishRow = dishes[0] ?? {
    id: 'D0000',
    restaurant_id: restaurant.id,
    name: 'Menu reference',
    veg_type: 'veg',
    jain_friendly: false,
    spice_level: 1,
    allergens: [],
    price: 200,
    prep_minutes: 15,
    rating: 4.0,
  };
  const sampleEta = computeDishEta(referenceDish, restaurant, constraintProfile);

  let smartRescue = null;
  if (!restaurant.is_open || compatibleCount === 0) {
    const cityCatalog = await fetchCityCatalog(supabase, constraintProfile.city);
    smartRescue = runSmartRescue({
      restaurants: cityCatalog.restaurants,
      dishes: cityCatalog.dishes,
      profile: constraintProfile,
      triggerReason: !restaurant.is_open ? 'restaurant_closed' : 'no_exact_match',
      flexible: {
        preferredCuisine: restaurant.cuisine,
        maxBudgetRupees: constraintProfile.maxBudgetRupees ?? null,
        maxEtaMinutes: constraintProfile.maxEtaMinutes ?? null,
        requestedRestaurantName: restaurant.name,
      },
    });
  }

  return {
    restaurant: toSafeRestaurantProjection(restaurant),
    distanceKm: sampleEta.distanceKm,
    estimatedTravelMinutes: sampleEta.travelMinutes + sampleEta.dispatchBufferMinutes,
    totalDishes: items.length,
    compatibleDishesCount: compatibleCount,
    dishes: items,
    smartRescue,
  };
}

async function loadProfileAndCartParallel(
  auth: AuthContext,
  prefetched?: { profile?: ProfileRow; cart?: CartRow }
): Promise<{ profile: ProfileRow; cart: CartRow }> {
  const [profRes, cartRes] = await Promise.all([
    prefetched?.profile
      ? Promise.resolve({ data: prefetched.profile, error: null })
      : auth.supabase.from('profiles').select('*').eq('user_id', auth.user.id).maybeSingle(),
    prefetched?.cart
      ? Promise.resolve({ data: prefetched.cart, error: null })
      : auth.supabase.from('carts').select('*').eq('user_id', auth.user.id).maybeSingle(),
  ]);

  const profile =
    (profRes.data as ProfileRow | null) ?? (await loadOrCreateUserProfile(auth));
  const cart =
    (cartRes.data as CartRow | null) ?? (await ensureUserCartRow(auth, profile));

  return { profile, cart };
}

async function ensureUserCartRow(
  auth: AuthContext,
  profile: ProfileRow
): Promise<CartRow> {
  const { data: existing, error } = await auth.supabase
    .from('carts')
    .select('*')
    .eq('user_id', auth.user.id)
    .maybeSingle();

  if (error) {
    throw new CommerceError('INVALID_INPUT', `Failed loading cart: ${error.message}`, 500);
  }
  if (existing) {
    return existing as CartRow;
  }

  const writeDb = getPrivilegedDbClient(auth);
  const { data: created, error: createErr } = await writeDb
    .from('carts')
    .insert({
      user_id: auth.user.id,
      restaurant_id: null,
      cart_version: 1,
      canonical_hash: '',
      active_budget_rupees: null,
      delivery_address: profile.delivery_address || `${profile.city} City Center`,
      delivery_lat: profile.delivery_lat,
      delivery_lng: profile.delivery_lng,
    })
    .select('*')
    .single();

  if (createErr || !created) {
    const { data: raced } = await auth.supabase
      .from('carts')
      .select('*')
      .eq('user_id', auth.user.id)
      .maybeSingle();
    if (raced) return raced as CartRow;
    throw new CommerceError('INVALID_INPUT', 'Unable to initialize user cart.', 500);
  }
  return created as CartRow;
}

export async function viewCart(
  auth: AuthContext,
  prefetched?: {
    profile?: ProfileRow;
    cart?: CartRow;
    cartItems?: CartItemRow[];
  }
): Promise<CartViewResponse> {
  const { profile, cart } =
    prefetched?.profile && prefetched?.cart
      ? { profile: prefetched.profile, cart: prefetched.cart }
      : await loadProfileAndCartParallel(auth, prefetched);
  const constraintProfile = profileRowToConstraintProfile(profile, {
    maxBudgetRupees: resolveEffectiveCartBudget(
      profile.default_budget,
      cart.active_budget_rupees
    ),
  });

  let cartItems = prefetched?.cartItems;
  if (!cartItems) {
    const { data: rawItems, error: itemsErr } = await auth.supabase
      .from('cart_items')
      .select('*')
      .eq('cart_id', cart.id)
      .order('created_at', { ascending: true });

    if (itemsErr) {
      throw new CommerceError('INVALID_INPUT', `Failed loading cart items: ${itemsErr.message}`, 500);
    }
    cartItems = (rawItems ?? []) as CartItemRow[];
  }
  if (cartItems.length === 0 || !cart.restaurant_id) {
    const emptyPassport = buildCartSafetyPassport({
      cartId: cart.id,
      items: [],
      profile: constraintProfile,
      scope: 'cart',
      cartVersion: cart.cart_version,
    });
    return {
      cartId: cart.id,
      restaurant: null,
      cartVersion: cart.cart_version,
      cartHash: emptyPassport.staleness.cartHash,
      deliveryAddress: cart.delivery_address || profile.delivery_address,
      deliveryLat: cart.delivery_lat ?? profile.delivery_lat,
      deliveryLng: cart.delivery_lng ?? profile.delivery_lng,
      items: [],
      subtotalRupees: 0,
      deliveryFeeRupees: 0,
      totalRupees: 0,
      etaMinutes: 0,
      requiresSecondConfirm: false,
      cartSafetyPassport: emptyPassport,
      smartRescue: null,
    };
  }

  const dishIds = cartItems.map((i) => i.dish_id);
  const [{ data: restData }, { data: dishesData }] = await Promise.all([
    auth.supabase.from('restaurants').select('*').eq('id', cart.restaurant_id).single(),
    auth.supabase.from('dishes').select('*').in('id', dishIds),
  ]);

  const restaurant = restData as RestaurantRow;
  const dishMap = new Map<string, DishRow>(
    ((dishesData ?? []) as DishRow[]).map((d) => [d.id, d])
  );

  const lineInputs = [];
  const viewItems: CartViewItem[] = [];
  for (const ci of cartItems) {
    const dish = dishMap.get(ci.dish_id);
    if (!dish) continue;

    lineInputs.push({
      dish,
      restaurant,
      quantity: ci.quantity,
      unitPriceSnapshot: ci.unit_price_snapshot,
    });

    const itemPassport = buildDishSafetyPassport({
      dish,
      restaurant,
      profile: constraintProfile,
      scope: 'cart_item',
      quantity: ci.quantity,
      cartVersion: cart.cart_version,
    });

    viewItems.push({
      cartItemId: ci.id,
      dish,
      quantity: ci.quantity,
      unitPriceRupees: dish.price,
      lineTotalRupees: dish.price * ci.quantity,
      safetyPassport: itemPassport,
    });
  }

  const cartPassport = buildCartSafetyPassport({
    cartId: cart.id,
    items: lineInputs,
    profile: constraintProfile,
    scope: 'cart',
    cartVersion: cart.cart_version,
  });

  let smartRescue = null;
  if (cartPassport.failedChecks.length > 0) {
    const catalog = await fetchCityCatalog(auth.supabase, constraintProfile.city);
    smartRescue = runSmartRescue({
      restaurants: catalog.restaurants,
      dishes: catalog.dishes,
      profile: constraintProfile,
      triggerReason: !restaurant.is_open ? 'restaurant_closed' : 'hard_safety_conflict',
      flexible: {
        preferredCuisine: restaurant.cuisine,
        maxBudgetRupees: constraintProfile.maxBudgetRupees ?? null,
        maxEtaMinutes: constraintProfile.maxEtaMinutes ?? null,
      },
    });
  }

  return {
    cartId: cart.id,
    restaurant: toSafeRestaurantProjection(restaurant),
    cartVersion: cart.cart_version,
    cartHash: cartPassport.staleness.cartHash,
    deliveryAddress: cart.delivery_address || profile.delivery_address,
    deliveryLat: cart.delivery_lat ?? profile.delivery_lat,
    deliveryLng: cart.delivery_lng ?? profile.delivery_lng,
    items: viewItems,
    subtotalRupees: cartPassport.totalRupees,
    deliveryFeeRupees: 0,
    totalRupees: cartPassport.totalRupees,
    etaMinutes: cartPassport.maxItemEtaMinutes,
    requiresSecondConfirm: cartPassport.requiresSecondConfirm,
    cartSafetyPassport: cartPassport,
    smartRescue,
  };
}

async function syncCartVersionAndInvalidateTokens(
  auth: AuthContext,
  cartId: string,
  restaurantId: string | null,
  nextCartVersion: number,
  options?: { activeBudgetRupees?: number | null }
): Promise<{ effectiveRestaurantId: string | null; remainingItems: CartItemRow[] }> {
  const writeDb = getPrivilegedDbClient(auth);
  const { data: remainingItems, error: remErr } = await writeDb
    .from('cart_items')
    .select('*')
    .eq('cart_id', cartId)
    .order('created_at', { ascending: true });
  assertDbWriteOk(remErr, 'Failed reading updated cart items');

  const typedRemaining = (remainingItems ?? []) as CartItemRow[];
  const normalized = typedRemaining.map((item) => ({
    dishId: String(item.dish_id),
    quantity: Number(item.quantity),
    unitPriceRupees: Number(item.unit_price_snapshot),
  }));

  const effectiveRestaurantId = normalized.length === 0 ? null : restaurantId;
  const canonicalHash =
    normalized.length === 0 ? '' : computeCartHash(effectiveRestaurantId, normalized);
  const nextActiveBudget =
    normalized.length === 0
      ? null
      : options && 'activeBudgetRupees' in options
        ? options.activeBudgetRupees ?? null
        : undefined;

  const [{ error: cartUpdErr }, { error: invErr }] = await Promise.all([
    writeDb
      .from('carts')
      .update({
        restaurant_id: effectiveRestaurantId,
        cart_version: nextCartVersion,
        canonical_hash: canonicalHash,
        ...(nextActiveBudget !== undefined ? { active_budget_rupees: nextActiveBudget } : {}),
      })
      .eq('id', cartId)
      .eq('user_id', auth.user.id),
    writeDb
      .from('order_confirmations')
      .update({ status: 'invalidated' })
      .eq('cart_id', cartId)
      .eq('user_id', auth.user.id)
      .eq('status', 'pending'),
  ]);
  assertDbWriteOk(cartUpdErr, 'Failed updating cart version and hash');
  assertDbWriteOk(invErr, 'Failed invalidating stale confirmations');

  return { effectiveRestaurantId, remainingItems: typedRemaining };
}

async function acquireCartVersionLock(
  writeDb: SupabaseClient,
  cartId: string,
  userId: string,
  expectedVersion: number
): Promise<number> {
  const nextVersion = expectedVersion + 1;
  const { data: locked, error: lockErr } = await writeDb
    .from('carts')
    .update({ cart_version: nextVersion })
    .eq('id', cartId)
    .eq('user_id', userId)
    .eq('cart_version', expectedVersion)
    .select('id')
    .maybeSingle();

  assertDbWriteOk(lockErr, 'Failed acquiring cart update lock');
  if (!locked) {
    throw new CommerceError(
      'CART_CHANGED',
      'Cart was modified concurrently. Please review your cart and try again.',
      409,
      { passportStale: true }
    );
  }
  return nextVersion;
}

export async function mutateCart(
  auth: AuthContext,
  input: {
    action: 'add' | 'set_quantity' | 'remove' | 'swap';
    dish_id: string;
    quantity: number;
    swap_from_dish_id?: string;
    replace_cart?: boolean;
    max_budget?: number;
    approve_budget_override?: boolean;
  }
): Promise<CartViewResponse> {
  assertValidCartMutationInput(input);

  const { profile, cart } = await loadProfileAndCartParallel(auth);
  const constraintProfile = profileRowToConstraintProfile(profile);
  const writeDb = getPrivilegedDbClient(auth);

  const isRemoval =
    input.action === 'remove' || (input.action === 'set_quantity' && input.quantity === 0);

  const [{ data: existingRows, error: existingErr }, dishQueryRes] = await Promise.all([
    auth.supabase.from('cart_items').select('*').eq('cart_id', cart.id),
    isRemoval
      ? Promise.resolve({ data: null })
      : auth.supabase.from('dishes').select('*').eq('id', input.dish_id).maybeSingle(),
  ]);
  assertDbWriteOk(existingErr, 'Failed loading existing cart items');

  const existingItems = (existingRows ?? []) as CartItemRow[];

  // Handle item removal strictly for remove or set_quantity(0)
  if (isRemoval) {
    const target = existingItems.find((i) => i.dish_id === input.dish_id);
    if (!target) {
      throw new CommerceError('INVALID_INPUT', `Dish ${input.dish_id} is not in your cart.`, 404);
    }

    const nextVersion = await acquireCartVersionLock(writeDb, cart.id, auth.user.id, cart.cart_version);
    const { error: delErr } = await writeDb.from('cart_items').delete().eq('id', target.id);
    assertDbWriteOk(delErr, 'Failed removing cart item');

    const synced = await syncCartVersionAndInvalidateTokens(
      auth,
      cart.id,
      cart.restaurant_id,
      nextVersion
    );
    return viewCart(auth, {
      profile,
      cart: {
        ...cart,
        cart_version: nextVersion,
        restaurant_id: synced.effectiveRestaurantId,
        active_budget_rupees:
          synced.remainingItems.length === 0 ? null : cart.active_budget_rupees,
      },
      cartItems: synced.remainingItems,
    });
  }

  // Load candidate dish and restaurant strictly from authoritative DB
  const dishData = dishQueryRes.data;

  if (!dishData) {
    throw new CommerceError('INVALID_INPUT', `Dish ${input.dish_id} does not exist.`, 404);
  }
  const dish = dishData as DishRow;

  const { data: restData } = await auth.supabase
    .from('restaurants')
    .select('*')
    .eq('id', dish.restaurant_id)
    .single();
  const restaurant = restData as RestaurantRow;

  // Deterministic hard guardrails
  if (!restaurant.is_open) {
    const catalog = await fetchCityCatalog(auth.supabase, constraintProfile.city);
    const rescue = runSmartRescue({
      restaurants: catalog.restaurants,
      dishes: catalog.dishes,
      profile: constraintProfile,
      triggerReason: 'restaurant_closed',
      flexible: {
        preferredCuisine: restaurant.cuisine,
        requestedDishName: dish.name,
        requestedRestaurantName: restaurant.name,
      },
    });
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `Restaurant ${restaurant.name} (${restaurant.id}) is closed and cannot accept orders.`,
      422,
      { smartRescue: rescue }
    );
  }

  if (restaurant.city !== constraintProfile.city) {
    throw new CommerceError(
      'INVALID_INPUT',
      `Dish ${dish.id} is in ${restaurant.city}, outside your profile city (${constraintProfile.city}).`,
      422
    );
  }

  if (!isDietCompatible(dish, constraintProfile.diet)) {
    const catalog = await fetchCityCatalog(auth.supabase, constraintProfile.city);
    const rescue = runSmartRescue({
      restaurants: catalog.restaurants,
      dishes: catalog.dishes,
      profile: constraintProfile,
      triggerReason: 'hard_safety_conflict',
      flexible: {
        preferredCuisine: restaurant.cuisine,
        requestedDishName: dish.name,
      },
    });
    throw new CommerceError(
      'DIET_VIOLATION',
      `${dish.name} (${dish.veg_type}, jain=${dish.jain_friendly}) violates your ${constraintProfile.diet} diet.`,
      422,
      { smartRescue: rescue }
    );
  }

  const allergenEval = evaluateAllergens(dish, constraintProfile);
  if (allergenEval.status === 'fail' || allergenEval.status === 'unknown') {
    const catalog = await fetchCityCatalog(auth.supabase, constraintProfile.city);
    const rescue = runSmartRescue({
      restaurants: catalog.restaurants,
      dishes: catalog.dishes,
      profile: constraintProfile,
      triggerReason: 'hard_safety_conflict',
      flexible: {
        preferredCuisine: restaurant.cuisine,
        requestedDishName: dish.name,
      },
    });
    throw new CommerceError('ALLERGEN_VIOLATION', allergenEval.headline, 422, {
      allergenEvaluation: allergenEval,
      smartRescue: rescue,
    });
  }

  // Handle single-restaurant lock
  const willClearCart = Boolean(input.replace_cart) && cart.restaurant_id !== restaurant.id;
  if (
    cart.restaurant_id &&
    cart.restaurant_id !== restaurant.id &&
    existingItems.length > 0 &&
    !input.replace_cart
  ) {
    throw new CommerceError(
      'CART_CHANGED',
      `Your cart currently contains dishes from ${cart.restaurant_id}. Confirm replace_cart=true or clear the cart before switching to ${restaurant.id}.`,
      409,
      { currentRestaurantId: cart.restaurant_id, attemptedRestaurantId: restaurant.id }
    );
  }

  // Compute proposed cart state to check backend budget strictly
  let workingItems = willClearCart ? [] : [...existingItems];
  if (input.action === 'swap') {
    if (input.swap_from_dish_id) {
      if (!workingItems.some((i) => i.dish_id === input.swap_from_dish_id)) {
        throw new CommerceError(
          'INVALID_INPUT',
          `Dish ${input.swap_from_dish_id} is not in your cart to swap.`,
          404
        );
      }
      workingItems = workingItems.filter((i) => i.dish_id !== input.swap_from_dish_id);
    } else if (workingItems.length === 1) {
      workingItems = [];
    } else if (workingItems.length > 1) {
      throw new CommerceError(
        'INVALID_INPUT',
        'Provide swap_from_dish_id when cart contains multiple dishes.',
        400
      );
    }
  }

  const existingTarget = workingItems.find((i) => i.dish_id === dish.id);
  const nextQuantity =
    input.action === 'add'
      ? (existingTarget?.quantity ?? 0) + input.quantity
      : input.quantity;

  if (nextQuantity < 1 || nextQuantity > 50) {
    throw new CommerceError(
      'INVALID_INPUT',
      nextQuantity > 50
        ? `Cannot set quantity of ${dish.name} to ${nextQuantity} (maximum per dish is 50).`
        : 'Dish quantity must be at least 1.',
      400
    );
  }

  const otherItemsTotal = workingItems
    .filter((i) => i.dish_id !== dish.id)
    .reduce((sum, i) => sum + i.quantity * i.unit_price_snapshot, 0);

  // Refresh authoritative unit prices on any other existing dishes
  const otherDishIds = workingItems
    .filter((i) => i.dish_id !== dish.id)
    .map((i) => i.dish_id);
  let authoritativeOtherTotal = otherItemsTotal;
  if (otherDishIds.length > 0) {
    const { data: otherDishes, error: otherErr } = await auth.supabase
      .from('dishes')
      .select('id, price')
      .in('id', otherDishIds);
    assertDbWriteOk(otherErr, 'Failed verifying other dish prices');
    const priceById = new Map<string, number>(
      ((otherDishes ?? []) as Array<{ id: string; price: number }>).map((d) => [d.id, d.price])
    );
    authoritativeOtherTotal = workingItems
      .filter((i) => i.dish_id !== dish.id)
      .reduce((sum, i) => sum + i.quantity * (priceById.get(i.dish_id) ?? i.unit_price_snapshot), 0);
  }

  const proposedTotal = authoritativeOtherTotal + nextQuantity * dish.price;
  const effectiveBudget = resolveEffectiveCartBudget(
    profile.default_budget,
    willClearCart ? null : cart.active_budget_rupees,
    input.max_budget ?? null
  );

  if (
    effectiveBudget !== null &&
    proposedTotal > effectiveBudget &&
    !input.approve_budget_override
  ) {
    throw new CommerceError(
      'BUDGET_EXCEEDED',
      `Cart total ₹${proposedTotal} exceeds your budget limit of ₹${effectiveBudget}. Explicit approval is required to exceed your budget.`,
      422,
      {
        proposedTotalRupees: proposedTotal,
        budgetLimitRupees: effectiveBudget,
        requiresBudgetApproval: true,
      }
    );
  }

  const candidateTempBudget = willClearCart
    ? input.max_budget ?? null
    : resolveEffectiveCartBudget(null, cart.active_budget_rupees, input.max_budget ?? null);

  const nextActiveBudget =
    input.approve_budget_override &&
    effectiveBudget !== null &&
    proposedTotal > effectiveBudget
      ? proposedTotal
      : candidateTempBudget;

  // Acquire optimistic cart version lock BEFORE writing items to eliminate race conditions
  const nextVersion = await acquireCartVersionLock(writeDb, cart.id, auth.user.id, cart.cart_version);

  if (willClearCart) {
    const { error: clearErr } = await writeDb.from('cart_items').delete().eq('cart_id', cart.id);
    assertDbWriteOk(clearErr, 'Failed clearing cart items');
  } else if (input.action === 'swap') {
    if (input.swap_from_dish_id) {
      const { error: swapDelErr } = await writeDb
        .from('cart_items')
        .delete()
        .eq('cart_id', cart.id)
        .eq('dish_id', input.swap_from_dish_id);
      assertDbWriteOk(swapDelErr, 'Failed removing swapped dish');
    } else if (existingItems.length === 1 && existingItems[0]) {
      const { error: swapSingleErr } = await writeDb
        .from('cart_items')
        .delete()
        .eq('id', existingItems[0].id);
      assertDbWriteOk(swapSingleErr, 'Failed removing previous dish during swap');
    }
  }

  const { error: upsertErr } = await writeDb.from('cart_items').upsert(
    {
      cart_id: cart.id,
      dish_id: dish.id,
      quantity: nextQuantity,
      unit_price_snapshot: dish.price,
    },
    { onConflict: 'cart_id,dish_id' }
  );
  assertDbWriteOk(upsertErr, 'Failed updating cart item');

  const synced = await syncCartVersionAndInvalidateTokens(
    auth,
    cart.id,
    restaurant.id,
    nextVersion,
    { activeBudgetRupees: nextActiveBudget }
  );

  return viewCart(auth, {
    profile,
    cart: {
      ...cart,
      cart_version: nextVersion,
      restaurant_id: synced.effectiveRestaurantId,
      active_budget_rupees:
        synced.remainingItems.length === 0 ? null : nextActiveBudget ?? cart.active_budget_rupees,
    },
    cartItems: synced.remainingItems,
  });
}

export async function previewOrder(
  auth: AuthContext,
  input?: {
    delivery_address?: string;
    delivery_lat?: number;
    delivery_lng?: number;
    max_budget?: number;
    approve_budget_override?: boolean;
  }
): Promise<OrderPreviewResponse> {
  const { profile, cart: existingCart } = await loadProfileAndCartParallel(auth);
  const writeDb = getPrivilegedDbClient(auth);

  const tightenedBudget = resolveEffectiveCartBudget(
    profile.default_budget,
    existingCart.active_budget_rupees,
    input?.max_budget ?? null
  );
  const activeBudgetChanged =
    input?.max_budget !== undefined &&
    tightenedBudget !== (existingCart.active_budget_rupees ?? null);

  // If delivery address, coordinates, or active request budget changed, update cart & increment version first
  if (
    input?.delivery_address !== undefined ||
    input?.delivery_lat !== undefined ||
    input?.delivery_lng !== undefined ||
    activeBudgetChanged
  ) {
    const { data: itemsForHash, error: hashReadErr } = await auth.supabase
      .from('cart_items')
      .select('dish_id, quantity, unit_price_snapshot')
      .eq('cart_id', existingCart.id);
    assertDbWriteOk(hashReadErr, 'Failed reading cart items for preview');

    const canonicalHash =
      existingCart.restaurant_id && (itemsForHash ?? []).length > 0
        ? computeCartHash(
            existingCart.restaurant_id,
            (itemsForHash ?? []).map((x) => ({
              dishId: String(x.dish_id),
              quantity: Number(x.quantity),
              unitPriceRupees: Number(x.unit_price_snapshot),
            }))
          )
        : '';
    const [{ error: previewCartUpdErr }, { error: invErr }] = await Promise.all([
      writeDb
        .from('carts')
        .update({
          ...(input?.delivery_address ? { delivery_address: input.delivery_address } : {}),
          ...(input?.delivery_lat !== undefined ? { delivery_lat: input.delivery_lat } : {}),
          ...(input?.delivery_lng !== undefined ? { delivery_lng: input.delivery_lng } : {}),
          ...(activeBudgetChanged ? { active_budget_rupees: tightenedBudget } : {}),
          cart_version: existingCart.cart_version + 1,
          canonical_hash: canonicalHash,
        })
        .eq('id', existingCart.id)
        .eq('user_id', auth.user.id),
      writeDb
        .from('order_confirmations')
        .update({ status: 'invalidated' })
        .eq('cart_id', existingCart.id)
        .eq('user_id', auth.user.id)
        .eq('status', 'pending'),
    ]);
    assertDbWriteOk(previewCartUpdErr, 'Failed updating cart delivery details');
    assertDbWriteOk(invErr, 'Failed invalidating previous confirmations');
  }

  const cart = await viewCart(auth, {
    profile,
    cart: activeBudgetChanged
      ? {
          ...existingCart,
          active_budget_rupees: tightenedBudget,
          cart_version: existingCart.cart_version + 1,
          ...(input?.delivery_address ? { delivery_address: input.delivery_address } : {}),
          ...(input?.delivery_lat !== undefined ? { delivery_lat: input.delivery_lat } : {}),
          ...(input?.delivery_lng !== undefined ? { delivery_lng: input.delivery_lng } : {}),
        }
      : input?.delivery_address !== undefined ||
          input?.delivery_lat !== undefined ||
          input?.delivery_lng !== undefined
        ? {
            ...existingCart,
            cart_version: existingCart.cart_version + 1,
            ...(input?.delivery_address ? { delivery_address: input.delivery_address } : {}),
            ...(input?.delivery_lat !== undefined ? { delivery_lat: input.delivery_lat } : {}),
            ...(input?.delivery_lng !== undefined ? { delivery_lng: input.delivery_lng } : {}),
          }
        : existingCart,
  });
  if (!cart.cartId || !cart.restaurant || cart.items.length === 0) {
    throw new CommerceError('INVALID_INPUT', 'Cannot preview an empty cart.', 400);
  }

  if (!cart.restaurant.is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `Restaurant ${cart.restaurant.name} is currently closed.`,
      422
    );
  }

  const dietFailure = cart.cartSafetyPassport.failedChecks.find(
    (c) => c.category === 'dietary_compatibility' || c.category === 'jain_compatibility'
  );
  if (dietFailure) {
    throw new CommerceError('DIET_VIOLATION', dietFailure.summary, 422, {
      cartSafetyPassport: cart.cartSafetyPassport,
    });
  }

  const cityFailure = cart.cartSafetyPassport.failedChecks.find(
    (c) => c.category === 'city_match'
  );
  if (cityFailure) {
    throw new CommerceError('INVALID_INPUT', cityFailure.summary, 422, {
      cartSafetyPassport: cart.cartSafetyPassport,
    });
  }

  const allergenFailure = cart.cartSafetyPassport.failedChecks.find(
    (c) => c.category === 'allergen_check'
  );
  if (allergenFailure || !cart.cartSafetyPassport.isCheckoutAllowed) {
    throw new CommerceError(
      'ALLERGEN_VIOLATION',
      allergenFailure?.summary ?? 'Order blocked by Safety Passport checks.',
      422,
      { cartSafetyPassport: cart.cartSafetyPassport }
    );
  }

  const effectiveBudget = cart.cartSafetyPassport.budgetLimitRupees;
  if (
    effectiveBudget !== null &&
    cart.totalRupees > effectiveBudget &&
    !input?.approve_budget_override
  ) {
    throw new CommerceError(
      'BUDGET_EXCEEDED',
      `Order total ₹${cart.totalRupees} exceeds your budget of ₹${effectiveBudget}. Explicit approval is required.`,
      422,
      {
        totalRupees: cart.totalRupees,
        budgetLimitRupees: effectiveBudget,
      }
    );
  }

  // Ensure cart canonical_hash stored in DB stays synchronized
  const { error: hashSyncErr } = await writeDb
    .from('carts')
    .update({ canonical_hash: cart.cartHash })
    .eq('id', cart.cartId)
    .eq('user_id', auth.user.id);
  assertDbWriteOk(hashSyncErr, 'Failed syncing cart canonical hash');

  // Invalidate any stale pending tokens for this cart before minting a fresh Stage-1 token
  const { error: staleInvErr } = await writeDb
    .from('order_confirmations')
    .update({ status: 'invalidated' })
    .eq('cart_id', cart.cartId)
    .eq('user_id', auth.user.id)
    .eq('status', 'pending');
  assertDbWriteOk(staleInvErr, 'Failed invalidating old confirmations');

  const requiresSecondConfirm = cart.totalRupees > HIGH_VALUE_THRESHOLD_RUPEES;
  const { confirmationId, tokenHash, claims } = mintConfirmationToken({
    userId: auth.user.id,
    cartId: cart.cartId,
    restaurantId: cart.restaurant.id,
    cartVersion: cart.cartVersion,
    cartHash: cart.cartHash,
    preferencesHash: cart.cartSafetyPassport.staleness.preferencesHash,
    passportSignature: cart.cartSafetyPassport.staleness.passportSignature,
    deliveryAddress: cart.deliveryAddress,
    totalRupees: cart.totalRupees,
    stage: 1,
  });

  const { error: insertErr } = await writeDb.from('order_confirmations').insert({
    token_hash: tokenHash,
    user_id: auth.user.id,
    cart_id: cart.cartId,
    restaurant_id: cart.restaurant.id,
    cart_version: cart.cartVersion,
    cart_hash: cart.cartHash,
    preferences_hash: cart.cartSafetyPassport.staleness.preferencesHash,
    passport_signature: cart.cartSafetyPassport.staleness.passportSignature,
    total_rupees: cart.totalRupees,
    stage: 1,
    requires_second_confirm: requiresSecondConfirm,
    passport_snapshot: cart.cartSafetyPassport as unknown as Record<string, unknown>,
    status: 'pending',
    expires_at: claims.expiresAtIso,
  });
  assertDbWriteOk(insertErr, 'Failed creating order confirmation');

  return {
    confirmation_id: confirmationId,
    expires_at: claims.expiresAtIso,
    stage: 1,
    requires_second_confirm: requiresSecondConfirm,
    high_value_threshold_rupees: HIGH_VALUE_THRESHOLD_RUPEES,
    restaurant: cart.restaurant,
    items: cart.items.map((item) => ({
      dish_id: item.dish.id,
      dish_name: item.dish.name,
      quantity: item.quantity,
      unit_price_rupees: item.unitPriceRupees,
      line_total_rupees: item.lineTotalRupees,
    })),
    subtotal_rupees: cart.subtotalRupees,
    delivery_fee_rupees: 0,
    total_rupees: cart.totalRupees,
    eta_minutes: cart.etaMinutes,
    delivery_city: profile.city,
    delivery_address: cart.deliveryAddress,
    cart_safety_passport: {
      ...cart.cartSafetyPassport,
      scope: 'order_preview',
    },
    simulated_notice: SIMULATED_ORDER_NOTICE,
  };
}

export async function placeOrder(
  auth: AuthContext,
  input: {
    confirmation_id: string;
    second_confirmation_id?: string;
    confirm_high_value?: boolean;
  }
): Promise<OrderTrackingResponse | SecondStageChallengeResponse> {
  const claims1 = verifyConfirmationTokenSignature(input.confirmation_id);
  const claims2 = input.second_confirmation_id
    ? verifyConfirmationTokenSignature(input.second_confirmation_id)
    : null;
  const claims = assertMatchingConfirmationClaims(claims1, claims2, auth.user.id);
  const tokenToVerify = input.second_confirmation_id ?? input.confirmation_id;

  const profile = await loadOrCreateUserProfile(auth);
  const cart = await viewCart(auth);

  if (!cart.cartId || !cart.restaurant || cart.items.length === 0) {
    throw new CommerceError('INVALID_INPUT', 'Cart is empty.', 400);
  }

  if (!cart.restaurant.is_open) {
    throw new CommerceError(
      'RESTAURANT_CLOSED',
      `Restaurant ${cart.restaurant.name} is closed.`,
      422
    );
  }

  // Run staleness/TOCTOU checks BEFORE safety error classification so post-preview mutations
  // cleanly return 409 CART_CHANGED rather than misreporting a stale state as 422 ALLERGEN_VIOLATION.
  const currentPrefHash = cart.cartSafetyPassport.staleness.preferencesHash;
  if (
    claims.cartId !== cart.cartId ||
    claims.cartVersion !== cart.cartVersion ||
    claims.cartHash !== cart.cartHash ||
    claims.preferencesHash !== currentPrefHash ||
    claims.passportSignature !== cart.cartSafetyPassport.staleness.passportSignature ||
    claims.totalRupees !== cart.totalRupees ||
    (claims.deliveryAddress !== undefined && claims.deliveryAddress !== cart.deliveryAddress)
  ) {
    throw new CommerceError(
      'CART_CHANGED',
      'Cart items, prices, delivery address, or safety preferences changed after preview. Please run preview_order again.',
      409,
      { passportStale: true }
    );
  }

  const dietFailure = cart.cartSafetyPassport.failedChecks.find(
    (c) => c.category === 'dietary_compatibility' || c.category === 'jain_compatibility'
  );
  if (dietFailure) {
    throw new CommerceError('DIET_VIOLATION', dietFailure.summary, 422);
  }

  const cityFailure = cart.cartSafetyPassport.failedChecks.find(
    (c) => c.category === 'city_match'
  );
  if (cityFailure) {
    throw new CommerceError('INVALID_INPUT', cityFailure.summary, 422);
  }

  const allergenFailure = cart.cartSafetyPassport.failedChecks.find(
    (c) => c.category === 'allergen_check'
  );
  if (allergenFailure || !cart.cartSafetyPassport.isCheckoutAllowed) {
    throw new CommerceError(
      'ALLERGEN_VIOLATION',
      allergenFailure?.summary ?? 'Safety Passport rejected checkout.',
      422
    );
  }

  const tokenHash = hashConfirmationToken(tokenToVerify);
  const writeDb = getPrivilegedDbClient(auth);

  // Enforce strict two-stage confirmation for orders above ₹2,000
  if (cart.totalRupees > HIGH_VALUE_THRESHOLD_RUPEES && claims.stage === 1) {
    const { data: consumedStage1, error: stage1Err } = await writeDb
      .from('order_confirmations')
      .update({
        status: 'consumed',
        consumed_at: new Date().toISOString(),
      })
      .eq('token_hash', tokenHash)
      .eq('user_id', auth.user.id)
      .eq('cart_id', cart.cartId)
      .eq('cart_version', cart.cartVersion)
      .eq('cart_hash', cart.cartHash)
      .eq('preferences_hash', currentPrefHash)
      .eq('passport_signature', cart.cartSafetyPassport.staleness.passportSignature)
      .eq('stage', 1)
      .eq('status', 'pending')
      .gt('expires_at', new Date().toISOString())
      .select('id')
      .maybeSingle();

    if (stage1Err || !consumedStage1) {
      throw new CommerceError(
        'INVALID_CONFIRMATION',
        'Stage-1 confirmation is invalid, expired, or already used.',
        403
      );
    }

    const stage2 = mintConfirmationToken({
      userId: auth.user.id,
      cartId: cart.cartId,
      restaurantId: cart.restaurant.id,
      cartVersion: cart.cartVersion,
      cartHash: cart.cartHash,
      preferencesHash: currentPrefHash,
      passportSignature: cart.cartSafetyPassport.staleness.passportSignature,
      deliveryAddress: cart.deliveryAddress,
      totalRupees: cart.totalRupees,
      stage: 2,
    });

    const { error: stage2InsertErr } = await writeDb
      .from('order_confirmations')
      .insert({
        token_hash: stage2.tokenHash,
        user_id: auth.user.id,
        cart_id: cart.cartId,
        restaurant_id: cart.restaurant.id,
        cart_version: cart.cartVersion,
        cart_hash: cart.cartHash,
        preferences_hash: currentPrefHash,
        passport_signature: cart.cartSafetyPassport.staleness.passportSignature,
        total_rupees: cart.totalRupees,
        stage: 2,
        requires_second_confirm: true,
        parent_confirmation_id: consumedStage1.id,
        passport_snapshot: cart.cartSafetyPassport as unknown as Record<string, unknown>,
        status: 'pending',
        expires_at: stage2.claims.expiresAtIso,
      });
    assertDbWriteOk(stage2InsertErr, 'Failed creating Stage-2 confirmation');

    const effectiveBudget = cart.cartSafetyPassport.budgetLimitRupees;
    const budgetExcess =
      effectiveBudget !== null && cart.totalRupees > effectiveBudget
        ? cart.totalRupees - effectiveBudget
        : null;

    return {
      ok: false,
      status: 'SECOND_CONFIRMATION_REQUIRED',
      message: `Order total ₹${cart.totalRupees} exceeds ₹${HIGH_VALUE_THRESHOLD_RUPEES}. Please confirm a second time using stage2_confirmation_id.`,
      total_rupees: cart.totalRupees,
      threshold_rupees: HIGH_VALUE_THRESHOLD_RUPEES,
      budget_limit_rupees: effectiveBudget,
      budget_excess_rupees: budgetExcess,
      stage2_confirmation_id: stage2.confirmationId,
      expires_at: stage2.claims.expiresAtIso,
    };
  }

  if (cart.totalRupees > HIGH_VALUE_THRESHOLD_RUPEES && claims.stage === 2 && !input.confirm_high_value) {
    throw new CommerceError(
      'INVALID_CONFIRMATION',
      'Orders above ₹2,000 require explicit high-value approval (confirm_high_value: true).',
      428
    );
  }

  const expectedStage: 1 | 2 = cart.totalRupees > HIGH_VALUE_THRESHOLD_RUPEES ? 2 : 1;
  const orderId = `ORD-${randomUUID().slice(0, 8).toUpperCase()}`;

  const { data: rpcResult, error: rpcErr } = await writeDb.rpc('place_order_atomic', {
    p_user_id: auth.user.id,
    p_order_id: orderId,
    p_token_hash: tokenHash,
    p_cart_version: cart.cartVersion,
    p_cart_hash: cart.cartHash,
    p_preferences_hash: currentPrefHash,
    p_passport_signature: cart.cartSafetyPassport.staleness.passportSignature,
    p_expected_stage: expectedStage,
    p_eta_minutes: Math.max(1, cart.etaMinutes),
    p_delivery_city: profile.city,
    p_delivery_address: cart.deliveryAddress,
    p_delivery_lat: cart.deliveryLat,
    p_delivery_lng: cart.deliveryLng,
  });

  if (rpcErr || !rpcResult) {
    throw new CommerceError(
      'INVALID_INPUT',
      `Order placement failed: ${rpcErr?.message ?? 'Unknown RPC failure'}`,
      500
    );
  }

  const parsedRpc = rpcResult as {
    ok: boolean;
    order_id?: string;
    error_code?: string;
    message?: string;
  };

  if (!parsedRpc.ok) {
    const code = (parsedRpc.error_code ?? 'INVALID_CONFIRMATION') as CanonicalErrorCode;
    throw new CommerceError(code, parsedRpc.message ?? 'Order confirmation failed.');
  }

  return trackOrder(auth, orderId);
}

export async function trackOrder(
  auth: AuthContext,
  orderId: string
): Promise<OrderTrackingResponse> {
  const { data: orderData, error: orderErr } = await auth.supabase
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .eq('user_id', auth.user.id)
    .maybeSingle();

  if (orderErr) {
    throw new CommerceError('INVALID_INPUT', `Failed loading order: ${orderErr.message}`, 500);
  }
  if (!orderData) {
    throw new CommerceError('ORDER_NOT_FOUND', `Order ${orderId} not found.`, 404);
  }

  const order = orderData as OrderRow;
  const effectiveStatus = computeEffectiveOrderStatus({
    persistedStatus: order.status,
    manualStageOverride: order.manual_stage_override,
    placedAtIso: order.placed_at,
  });

  const [{ data: itemsData }, { data: eventsData }] = await Promise.all([
    auth.supabase.from('order_items').select('*').eq('order_id', order.id),
    auth.supabase
      .from('order_status_events')
      .select('*')
      .eq('order_id', order.id)
      .order('occurred_at', { ascending: true }),
  ]);

  const existingEvents = (eventsData ?? []) as OrderStatusEventRow[];
  const existingStatuses = new Set<OrderStatus>(existingEvents.map((e) => e.status));

  const writeDb = getPrivilegedDbClient(auth);

  if (effectiveStatus !== order.status && effectiveStatus !== 'CANCELLED') {
    const { error: statusUpdErr } = await writeDb
      .from('orders')
      .update({ status: effectiveStatus })
      .eq('id', order.id)
      .eq('user_id', auth.user.id);
    assertDbWriteOk(statusUpdErr, 'Failed syncing order status');
    order.status = effectiveStatus;
  }

  const missingMilestones = buildMissingLifecycleMilestones({
    placedAtIso: order.placed_at,
    targetStatus: effectiveStatus,
    existingStatuses,
  });

  if (missingMilestones.length > 0) {
    const { error: eventsErr } = await writeDb.from('order_status_events').upsert(
      missingMilestones.map((m) => ({
        order_id: order.id,
        user_id: auth.user.id,
        status: m.status,
        note: m.note,
        occurred_at: m.occurred_at,
      })),
      { onConflict: 'order_id,status', ignoreDuplicates: true }
    );
    assertDbWriteOk(eventsErr, 'Failed appending order lifecycle events');
  }

  const { data: finalEvents } = await auth.supabase
    .from('order_status_events')
    .select('*')
    .eq('order_id', order.id)
    .order('occurred_at', { ascending: true });

  const { confirmation_id_hash: _c1, second_confirmation_id_hash: _c2, ...safeOrder } = order;
  void _c1;
  void _c2;

  return {
    order: safeOrder,
    effectiveStatus,
    cancellable: isOrderCancellable(effectiveStatus),
    items: (itemsData ?? []) as OrderItemRow[],
    events: (finalEvents ?? existingEvents) as OrderStatusEventRow[],
    simulatedNotice: SIMULATED_ORDER_NOTICE,
  };
}

export async function listUserOrders(auth: AuthContext): Promise<OrderTrackingResponse['order'][]> {
  const { data, error } = await auth.supabase
    .from('orders')
    .select(
      'id, user_id, restaurant_id, restaurant_name, status, subtotal_rupees, delivery_fee_rupees, total_rupees, eta_minutes, delivery_city, delivery_address, delivery_lat, delivery_lng, safety_passport_snapshot, is_simulated, manual_stage_override, placed_at, cancelled_at, created_at, updated_at'
    )
    .eq('user_id', auth.user.id)
    .order('created_at', { ascending: false });

  if (error) {
    throw new CommerceError('INVALID_INPUT', `Failed loading orders: ${error.message}`, 500);
  }

  return ((data ?? []) as OrderRow[]).map((order) => ({
    ...order,
    status: computeEffectiveOrderStatus({
      persistedStatus: order.status,
      manualStageOverride: order.manual_stage_override,
      placedAtIso: order.placed_at,
    }),
  }));
}

export async function cancelOrder(
  auth: AuthContext,
  orderId: string,
  reason?: string
): Promise<OrderTrackingResponse> {
  const current = await trackOrder(auth, orderId);

  if (!current.cancellable) {
    throw new CommerceError(
      'ORDER_NOT_CANCELLABLE',
      `Order ${orderId} is already ${current.effectiveStatus} and can no longer be cancelled.`,
      422
    );
  }

  const nowIso = new Date().toISOString();
  const writeDb = getPrivilegedDbClient(auth);
  const { error: cancelOrdErr } = await writeDb
    .from('orders')
    .update({
      status: 'CANCELLED',
      manual_stage_override: 'CANCELLED',
      cancelled_at: nowIso,
    })
    .eq('id', orderId)
    .eq('user_id', auth.user.id);
  assertDbWriteOk(cancelOrdErr, 'Failed cancelling order');

  const { error: cancelEvtErr } = await writeDb.from('order_status_events').upsert(
    {
      order_id: orderId,
      user_id: auth.user.id,
      status: 'CANCELLED',
      note: reason ? `Cancelled by user: ${reason}` : 'Cancelled by user while eligible.',
      occurred_at: nowIso,
    },
    { onConflict: 'order_id,status', ignoreDuplicates: true }
  );
  assertDbWriteOk(cancelEvtErr, 'Failed recording cancellation event');

  return trackOrder(auth, orderId);
}

export async function advanceDemoOrderStage(
  auth: AuthContext,
  orderId: string
): Promise<OrderTrackingResponse> {
  const current = await trackOrder(auth, orderId);
  const next = nextDemoStage(current.effectiveStatus);
  if (!next) {
    return current;
  }

  const writeDb = getPrivilegedDbClient(auth);
  const { error: advOrdErr } = await writeDb
    .from('orders')
    .update({
      status: next,
      manual_stage_override: next,
    })
    .eq('id', orderId)
    .eq('user_id', auth.user.id);
  assertDbWriteOk(advOrdErr, 'Failed advancing simulated order stage');

  const { error: advEvtErr } = await writeDb.from('order_status_events').upsert(
    {
      order_id: orderId,
      user_id: auth.user.id,
      status: next,
      note: `Simulated demo step advanced to ${next}.`,
      occurred_at: new Date().toISOString(),
    },
    { onConflict: 'order_id,status', ignoreDuplicates: true }
  );
  assertDbWriteOk(advEvtErr, 'Failed recording stage advance event');

  return trackOrder(auth, orderId);
}
