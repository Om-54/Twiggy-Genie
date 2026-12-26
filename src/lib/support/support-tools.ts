import type { AuthContext } from '@/lib/auth/session';
import {
  formatAllergenLabel,
  formatDietLabel,
  formatOrderStatusLabel,
  getPassportHeadline,
} from '@/lib/commerce/formatters';
import {
  computeEffectiveOrderStatus,
  isOrderCancellable,
} from '@/lib/commerce/order-lifecycle';
import {
  getRestaurantMenu,
  listUserOrders,
  loadOrCreateUserProfile,
  profileRowToConstraintProfile,
  searchRestaurantsAndDishes,
  viewCart,
} from '@/lib/commerce/service';
import type { ProfileRow } from '@/lib/database/types';
import type { SupportCardPayload } from './types';

/**
 * Strictly read-only order lookup scoped to verified `auth.user.id`.
 * Never executes status writes or returns other users' orders.
 */
export async function fetchSupportOrderCard(
  auth: AuthContext,
  explicitOrderId?: string
): Promise<{
  card: Extract<SupportCardPayload, { type: 'order_status' }> | null;
  ordersCount: number;
  profile: ProfileRow;
}> {
  const [profile, orders] = await Promise.all([
    loadOrCreateUserProfile(auth),
    listUserOrders(auth),
  ]);

  if (orders.length === 0) {
    return { card: null, ordersCount: 0, profile };
  }

  const target =
    (explicitOrderId
      ? orders.find((o) => o.id.toUpperCase() === explicitOrderId.toUpperCase())
      : undefined) ?? orders[0]!;

  const effectiveStatus = computeEffectiveOrderStatus({
    persistedStatus: target.status,
    manualStageOverride: target.manual_stage_override,
    placedAtIso: target.placed_at,
  });

  return {
    card: {
      type: 'order_status',
      orderId: target.id,
      restaurantName: target.restaurant_name,
      status: effectiveStatus,
      statusLabel: formatOrderStatusLabel(effectiveStatus),
      etaMinutes: target.eta_minutes ?? null,
      totalRupees: target.total_rupees,
      cancellable: isOrderCancellable(effectiveStatus),
      isSimulated: Boolean(target.is_simulated),
    },
    ordersCount: orders.length,
    profile,
  };
}

/**
 * Read-only budget and cart breakdown strictly scoped to `auth.user.id`.
 */
export async function fetchSupportBudgetAndCartCard(
  auth: AuthContext
): Promise<{
  card: Extract<SupportCardPayload, { type: 'budget_assistance' }>;
  profile: ProfileRow;
}> {
  const [profile, cart] = await Promise.all([
    loadOrCreateUserProfile(auth),
    viewCart(auth),
  ]);

  const approvedBudget =
    cart.cartSafetyPassport.budgetLimitRupees ?? profile.default_budget ?? null;
  const deltaRupees =
    approvedBudget !== null ? cart.totalRupees - approvedBudget : 0;

  return {
    card: {
      type: 'budget_assistance',
      cartTotalRupees: cart.totalRupees,
      approvedBudgetRupees: approvedBudget,
      deltaRupees,
      restaurantName: cart.restaurant?.name ?? null,
      itemCount: cart.items.reduce((sum, item) => sum + item.quantity, 0),
    },
    profile,
  };
}

/**
 * Read-only summary of user preferences (never exposes email, tokens, or full street address).
 */
export async function fetchSupportAccountCard(
  auth: AuthContext
): Promise<Extract<SupportCardPayload, { type: 'account_assistance' }>> {
  const profile = await loadOrCreateUserProfile(auth);
  return {
    type: 'account_assistance',
    city: profile.city,
    diet: formatDietLabel(profile.diet),
    allergens: profile.allergens.map(formatAllergenLabel),
    defaultBudget: profile.default_budget ?? null,
  };
}

/**
 * Read-only food safety explanation + deterministic Smart Rescue suggestions for blocked requests.
 * Requires verified `auth` so personal allergies & diet are never guessed.
 */
export async function fetchSupportSafetyAndRescueCards(params: {
  auth: AuthContext;
  queryText: string;
  restaurantId?: string;
  dishId?: string;
}): Promise<{
  safetyCard: Extract<SupportCardPayload, { type: 'food_safety' }> | null;
  rescueCard: Extract<SupportCardPayload, { type: 'smart_rescue' }> | null;
}> {
  const profile = await loadOrCreateUserProfile(params.auth);
  const constraints = profileRowToConstraintProfile(profile);

  // Clean food subject from question wording such as "why was prawn curry blocked?"
  const cleanedSubject = params.queryText
    .replace(/\b(?:why|was|is|this|dish|blocked|not|allowed|for|me|safe|can|eat|have)\b/gi, ' ')
    .replace(/[?!.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let safetyCard: Extract<SupportCardPayload, { type: 'food_safety' }> | null = null;
  let rescueCard: Extract<SupportCardPayload, { type: 'smart_rescue' }> | null = null;

  // If on a specific restaurant menu, inspect menu items for blocked matches or dishId
  if (params.restaurantId) {
    try {
      const menu = await getRestaurantMenu(params.auth, params.restaurantId, {
        query: cleanedSubject.length >= 3 ? cleanedSubject : undefined,
      });
      const focusItem =
        (params.dishId
          ? menu.dishes.find((i) => i.dish.id === params.dishId)
          : undefined) ??
        menu.dishes.find((i) => i.safetyPassport.overallStatus !== 'pass') ??
        menu.dishes[0];

      if (focusItem) {
        const blocked = focusItem.safetyPassport.overallStatus !== 'pass';
        safetyCard = {
          type: 'food_safety',
          title: !blocked
            ? `${focusItem.dish.name} passes listed checks`
            : `${focusItem.dish.name} is blocked by Safety Passport`,
          dietMode: formatDietLabel(constraints.diet),
          listedAllergens: constraints.allergens.map(formatAllergenLabel),
          dishName: focusItem.dish.name,
          dishId: focusItem.dish.id,
          blocked,
          reasons:
            focusItem.safetyPassport.failedChecks.length > 0
              ? focusItem.safetyPassport.failedChecks.map((c) => c.summary)
              : [getPassportHeadline(focusItem.safetyPassport)],
          disclaimer:
            'Checked against listed menu ingredients only; kitchen cross-contamination cannot be ruled out.',
        };
      }
    } catch {
      // Fall through cleanly to city-wide safety search
    }
  }

  const searchSubject = cleanedSubject.length >= 3 ? cleanedSubject : 'paneer';
  const search = await searchRestaurantsAndDishes(params.auth, {
    query: searchSubject,
    limit: 6,
  });

  if (!safetyCard) {
    const blockedMatch =
      search.topMatchingDishes.find((m) => m.safetyPassport.overallStatus !== 'pass') ?? null;
    if (blockedMatch) {
      safetyCard = {
        type: 'food_safety',
        title: `${blockedMatch.dish.name} (${blockedMatch.restaurant.name}) is blocked`,
        dietMode: formatDietLabel(constraints.diet),
        listedAllergens: constraints.allergens.map(formatAllergenLabel),
        dishName: blockedMatch.dish.name,
        dishId: blockedMatch.dish.id,
        blocked: true,
        reasons:
          blockedMatch.safetyPassport.failedChecks.length > 0
            ? blockedMatch.safetyPassport.failedChecks.map((c) => c.summary)
            : [getPassportHeadline(blockedMatch.safetyPassport)],
        disclaimer:
          'Checked against listed menu ingredients only; kitchen cross-contamination cannot be ruled out.',
      };
    } else {
      safetyCard = {
        type: 'food_safety',
        title: `Active Safety Rules (${profile.city})`,
        dietMode: formatDietLabel(constraints.diet),
        listedAllergens: constraints.allergens.map(formatAllergenLabel),
        blocked: false,
        reasons: [
          `Diet: ${formatDietLabel(constraints.diet)}`,
          constraints.allergens.length > 0
            ? `Excluded allergens: ${constraints.allergens.map(formatAllergenLabel).join(', ')}`
            : 'No excluded allergens configured',
        ],
        disclaimer:
          'Checked against listed menu ingredients only; kitchen cross-contamination cannot be ruled out.',
      };
    }
  }

  if (search.smartRescue && search.smartRescue.alternatives.length > 0) {
    rescueCard = {
      type: 'smart_rescue',
      reason: search.smartRescue.triggerExplanation,
      candidates: search.smartRescue.alternatives.slice(0, 3).map((c) => ({
        dishId: c.dishId,
        dishName: c.dishName,
        restaurantName: c.restaurantName,
        priceRupees: c.priceRupees,
        etaMinutes: c.etaMinutes,
        deltaSummary: c.whySuggested,
      })),
      question:
        search.smartRescue.clarifyingQuestion?.question ??
        'Would you like to open Genie or adjust your budget or timing target?',
    };
  }

  return { safetyCard, rescueCard };
}
