import type { DietaryMode, DishRow, RestaurantRow } from '@/lib/database/types';
import {
  buildDishSafetyPassport,
  computeDishEta,
  evaluateAllergens,
  isDietCompatible,
  normalizeAllergens,
} from '@/lib/safety-passport/engine';
import type { EtaBreakdown, UserConstraintProfile } from '@/lib/safety-passport/types';
import type {
  FlexibleConstraintInput,
  HardConstraintSummary,
  RelaxedDimension,
  RescueArchetype,
  SmartRescueAlternative,
  SmartRescueClarifyingQuestion,
  SmartRescueInput,
  SmartRescueResult,
  SmartRescueTriggerReason,
  TradeoffDelta,
} from './types';

const CUISINE_AFFINITY_MAP: Record<string, readonly string[]> = {
  Chinese: ['North Indian', 'Street Food', 'Biryani'],
  Biryani: ['North Indian', 'South Indian'],
  'North Indian': ['Biryani', 'Street Food', 'South Indian'],
  'South Indian': ['Biryani', 'Healthy', 'Street Food'],
  Seafood: ['South Indian', 'Biryani', 'North Indian'],
  'Street Food': ['North Indian', 'Chinese', 'South Indian'],
  Desserts: ['Healthy', 'South Indian'],
  Healthy: ['South Indian', 'Desserts'],
};

const DISH_KEYWORD_TO_CUISINE: ReadonlyArray<{
  readonly pattern: RegExp;
  readonly cuisine: string;
}> = [
  { pattern: /\b(seafood|sea\s+food|prawn|prawns|crab|crabs|fish|coastal)\b/i, cuisine: 'Seafood' },
  { pattern: /\bbiryani\b/i, cuisine: 'Biryani' },
  {
    pattern:
      /\b(chinese|indo[- ]?chinese|fried\s+rice|hakka|noodles|manchurian|chilli\s+paneer|momos)\b/i,
    cuisine: 'Chinese',
  },
  {
    pattern: /\b(street\s+food|chaat|pav\s+bhaji|vada\s+pav|samosa|kathi\s+roll|pani\s+puri|bhel)\b/i,
    cuisine: 'Street Food',
  },
  {
    pattern: /\b(south\s+indian|dosa|idli|upma|vada(?!\s+pav)|uttapam|sambar|lemon\s+rice)\b/i,
    cuisine: 'South Indian',
  },
  {
    pattern:
      /\b(north\s+indian|butter\s+chicken|paneer\s+butter|kadai\s+paneer|dal\s+makhani|naan|rogan\s+josh|chole\s+bhature|paratha|jeera\s+rice)\b/i,
    cuisine: 'North Indian',
  },
  {
    pattern: /\b(desserts?|mithai|gulab\s+jamun|rasmalai|halwa|kheer|custard|chikki|jalebi)\b/i,
    cuisine: 'Desserts',
  },
  { pattern: /\b(healthy|salad|khichdi|quinoa|smoothie|oats|sprouts)\b/i, cuisine: 'Healthy' },
];

const ARCHETYPE_LABELS: Record<RescueArchetype, string> = {
  budget_preserving: 'Stays Closest to Budget',
  fastest_eta: 'Fastest Delivery',
  balanced_knee: 'Best Balanced Meal',
  safe_cuisine_substitute: 'Safe Cuisine Alternative',
};

interface EvaluatedCandidate {
  dish: DishRow;
  restaurant: RestaurantRow;
  eta: EtaBreakdown;
  budgetDelta: number;
  etaDelta: number;
  spiceDelta: number;
  cuisinePenalty: number;
  cuisineMatched: boolean;
  objectiveKey: string;
}

function equalsIgnoreCase(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function formatDietLabel(diet: DietaryMode): string {
  switch (diet) {
    case 'veg':
      return 'Veg';
    case 'jain':
      return 'Jain';
    case 'eggetarian':
      return 'Eggetarian';
    case 'nonveg':
      return 'Non-veg';
  }
}

/**
 * Normalizes a cuisine string or infers a canonical dataset cuisine from a
 * dish/query phrase (covering all 8 cuisines and common dish keywords).
 */
export function normalizeCuisineOrInferFromQuery(
  queryOrCuisine: string | null | undefined
): string | null {
  if (!queryOrCuisine) {
    return null;
  }
  const trimmed = queryOrCuisine.trim();
  if (!trimmed) {
    return null;
  }
  for (const canonical of Object.keys(CUISINE_AFFINITY_MAP)) {
    if (equalsIgnoreCase(canonical, trimmed)) {
      return canonical;
    }
  }
  for (const rule of DISH_KEYWORD_TO_CUISINE) {
    if (rule.pattern.test(trimmed)) {
      return rule.cuisine;
    }
  }
  return null;
}

function inferCuisineFromDishName(dishName: string | null | undefined): string | null {
  return normalizeCuisineOrInferFromQuery(dishName);
}

function computeCuisineAffinityPenalty(
  requestedCuisine: string | null,
  candidateCuisine: string
): number {
  if (!requestedCuisine || equalsIgnoreCase(requestedCuisine, candidateCuisine)) {
    return 0;
  }
  const affinityKey = Object.keys(CUISINE_AFFINITY_MAP).find((key) =>
    equalsIgnoreCase(key, requestedCuisine)
  );
  if (affinityKey) {
    const closeNeighbors = CUISINE_AFFINITY_MAP[affinityKey] ?? [];
    if (closeNeighbors.some((c) => equalsIgnoreCase(c, candidateCuisine))) {
      return 1;
    }
  }
  return 2;
}

function computeSpiceDelta(
  spiceLevel: number,
  minSpice: number | null,
  maxSpice: number | null
): number {
  if (minSpice !== null && spiceLevel < minSpice) {
    return minSpice - spiceLevel;
  }
  if (maxSpice !== null && spiceLevel > maxSpice) {
    return spiceLevel - maxSpice;
  }
  return 0;
}

function compareQualityTieBreak(a: EvaluatedCandidate, b: EvaluatedCandidate): number {
  return (
    b.dish.rating - a.dish.rating ||
    a.dish.allergens.length - b.dish.allergens.length ||
    b.restaurant.rating - a.restaurant.rating ||
    a.eta.totalEtaMinutes - b.eta.totalEtaMinutes ||
    a.dish.price - b.dish.price ||
    a.dish.id.localeCompare(b.dish.id)
  );
}

function computeNormalizedL1Score(
  candidate: EvaluatedCandidate,
  maxBudgetRupees: number | null,
  maxEtaMinutes: number | null
): number {
  const budgetScale = Math.max(maxBudgetRupees ?? 250, 100);
  const etaScale = Math.max(maxEtaMinutes ?? 20, 15);
  return (
    candidate.budgetDelta / budgetScale +
    candidate.etaDelta / etaScale +
    0.5 * candidate.spiceDelta +
    0.75 * candidate.cuisinePenalty
  );
}

function detectTriggerReason(
  explicitReason: SmartRescueTriggerReason | undefined,
  restaurants: ReadonlyArray<RestaurantRow>,
  dishes: ReadonlyArray<DishRow>,
  profile: UserConstraintProfile,
  preferredCuisine: string | null,
  requestedDishName: string | null,
  requestedRestaurantName: string | null
): { reason: SmartRescueTriggerReason; explanation: string } {
  const cityRestaurants = restaurants.filter((r) => r.city === profile.city);
  const cityRestaurantMap = new Map(cityRestaurants.map((r) => [r.id, r]));

  if (requestedRestaurantName) {
    const reqRest = cityRestaurants.find((r) =>
      r.name.toLowerCase().includes(requestedRestaurantName.trim().toLowerCase())
    );
    if (reqRest && !reqRest.is_open) {
      return {
        reason: explicitReason ?? 'restaurant_closed',
        explanation: `${reqRest.name} in ${profile.city} is currently closed (is_open: false).`,
      };
    }
  }

  if (preferredCuisine) {
    const cuisineRestaurants = cityRestaurants.filter((r) =>
      equalsIgnoreCase(r.cuisine, preferredCuisine)
    );
    if (cuisineRestaurants.length === 0) {
      return {
        reason: explicitReason ?? 'cuisine_unavailable_in_city',
        explanation: `No ${preferredCuisine} restaurants operate in ${profile.city} in the verified catalog.`,
      };
    }

    const openCuisineRestaurants = cuisineRestaurants.filter((r) => r.is_open);
    if (openCuisineRestaurants.length === 0) {
      return {
        reason: explicitReason ?? 'restaurant_closed',
        explanation: `All ${preferredCuisine} restaurants in ${profile.city} are currently closed.`,
      };
    }

    const openCuisineRestIds = new Set(openCuisineRestaurants.map((r) => r.id));
    const dietSafeCuisineDishes = dishes.filter(
      (d) => openCuisineRestIds.has(d.restaurant_id) && isDietCompatible(d, profile.diet)
    );

    if (
      dietSafeCuisineDishes.length > 0 &&
      profile.allergens.length > 0 &&
      dietSafeCuisineDishes.every((d) => evaluateAllergens(d, profile).matchedAllergens.length > 0)
    ) {
      const userNorm = normalizeAllergens(profile.allergens);
      return {
        reason: explicitReason ?? 'all_cuisine_dishes_contain_allergen',
        explanation: `Every open ${preferredCuisine} dish in ${profile.city} contains declared allergen(s) (${userNorm.normalizedCanonical.join(', ') || userNorm.declaredRaw.join(', ')}).`,
      };
    }
  }

  if (requestedDishName) {
    const normalizedReq = requestedDishName.trim().toLowerCase();
    const matchingCityDishes = dishes.filter(
      (d) => cityRestaurantMap.has(d.restaurant_id) && d.name.toLowerCase().includes(normalizedReq)
    );
    if (matchingCityDishes.length > 0) {
      const anySafe = matchingCityDishes.some((d) => {
        const rest = cityRestaurantMap.get(d.restaurant_id);
        return (
          rest?.is_open === true &&
          isDietCompatible(d, profile.diet) &&
          evaluateAllergens(d, profile).matchedAllergens.length === 0
        );
      });
      if (!anySafe) {
        return {
          reason: explicitReason ?? 'hard_safety_conflict',
          explanation: `Requested "${requestedDishName}" conflicts with your hard dietary, allergen, or restaurant-open constraints in ${profile.city}.`,
        };
      }
    }
  }

  return {
    reason: explicitReason ?? 'no_exact_match',
    explanation: `No open dish in ${profile.city} simultaneously satisfied all hard safety checks and flexible budget/ETA/preference targets.`,
  };
}

function buildTradeoffDelta(
  candidate: EvaluatedCandidate,
  maxBudgetRupees: number | null,
  maxEtaMinutes: number | null,
  preferredCuisine: string | null
): TradeoffDelta {
  const relaxedDimensions: RelaxedDimension[] = [];
  const clauses: string[] = [];

  if (candidate.budgetDelta > 0 && maxBudgetRupees !== null) {
    relaxedDimensions.push('budget');
    clauses.push(`+₹${candidate.budgetDelta} above ₹${maxBudgetRupees} budget`);
  } else if (maxBudgetRupees !== null) {
    clauses.push(`within ₹${maxBudgetRupees} budget`);
  }

  if (candidate.etaDelta > 0 && maxEtaMinutes !== null) {
    relaxedDimensions.push('eta');
    clauses.push(`+${candidate.etaDelta} min above ${maxEtaMinutes} min target`);
  } else if (maxEtaMinutes !== null) {
    clauses.push(`within ${maxEtaMinutes} min target`);
  }

  if (candidate.spiceDelta > 0) {
    relaxedDimensions.push('spice');
    clauses.push(
      `spice ${candidate.dish.spice_level}/5 (${candidate.spiceDelta} step${candidate.spiceDelta > 1 ? 's' : ''} outside target)`
    );
  }

  if (!candidate.cuisineMatched && preferredCuisine) {
    relaxedDimensions.push('cuisine');
    clauses.push(`${candidate.restaurant.cuisine} pivot from ${preferredCuisine}`);
  }

  return {
    budgetDeltaRupees: candidate.budgetDelta,
    etaDeltaMinutes: candidate.etaDelta,
    spiceDelta: candidate.spiceDelta,
    cuisineMatched: candidate.cuisineMatched,
    relaxedDimensions,
    explanation:
      clauses.length > 0
        ? clauses.join(', ')
        : `Hard-safe ${candidate.restaurant.cuisine} option at ₹${candidate.dish.price} (${candidate.eta.totalEtaMinutes} min)`,
  };
}

function buildClarifyingQuestion(
  alternatives: ReadonlyArray<SmartRescueAlternative>,
  profile: UserConstraintProfile,
  maxBudgetRupees: number | null,
  maxEtaMinutes: number | null,
  triggerReason: SmartRescueTriggerReason,
  preferredCuisine: string | null
): SmartRescueClarifyingQuestion | null {
  const first = alternatives[0];
  if (!first) {
    return null;
  }

  const second = alternatives[1];
  let question: string;

  if (
    triggerReason === 'all_cuisine_dishes_contain_allergen' ||
    triggerReason === 'cuisine_unavailable_in_city'
  ) {
    const cuisineLabel = preferredCuisine ?? 'requested cuisine';
    question = second
      ? `Safe ${cuisineLabel} options aren't available under your locked rules in ${profile.city}. Would you like ${first.dishName} (₹${first.priceRupees}, ${first.etaMinutes} min) or ${second.dishName} (₹${second.priceRupees}, ${second.etaMinutes} min)?`
      : `Safe ${cuisineLabel} options aren't available under your locked rules in ${profile.city}. Would you like to order ${first.dishName} at ₹${first.priceRupees} (${first.etaMinutes} min)?`;
  } else if (second) {
    question =
      maxBudgetRupees !== null && maxEtaMinutes !== null
        ? `No ${formatDietLabel(profile.diet)} dish in ${profile.city} arrives within ${maxEtaMinutes} min under ₹${maxBudgetRupees}. Would you prefer ${first.dishName} (₹${first.priceRupees}, ${first.etaMinutes} min) or ${second.dishName} (₹${second.priceRupees}, ${second.etaMinutes} min)?`
        : `Which verified safe alternative in ${profile.city} works best for you: ${first.dishName} (₹${first.priceRupees}, ${first.etaMinutes} min) or ${second.dishName} (₹${second.priceRupees}, ${second.etaMinutes} min)?`;
  } else {
    question = `Would you like me to prepare ${first.dishName} from ${first.restaurantName} at ₹${first.priceRupees} (${first.etaMinutes} min)?`;
  }

  const suggestedQuickReplies: SmartRescueClarifyingQuestion['suggestedQuickReplies'] = alternatives
    .slice(0, 2)
    .map((alt) => ({
      label: `${alt.dishName} • ₹${alt.priceRupees} • ${alt.etaMinutes}m`,
      actionType: 'select_alternative',
      dishId: alt.dishId,
    }));

  const relaxedNumericAlt =
    alternatives.find((a) => a.tradeoff.budgetDeltaRupees > 0 || a.tradeoff.etaDeltaMinutes > 0) ??
    second ??
    first;

  if (relaxedNumericAlt.tradeoff.budgetDeltaRupees > 0) {
    suggestedQuickReplies.push({
      label: `Raise budget to ₹${relaxedNumericAlt.priceRupees}`,
      actionType: 'update_flexible_filter',
      updatedBudgetRupees: relaxedNumericAlt.priceRupees,
    });
  } else if (relaxedNumericAlt.tradeoff.etaDeltaMinutes > 0) {
    suggestedQuickReplies.push({
      label: `Allow up to ${relaxedNumericAlt.etaMinutes} min ETA`,
      actionType: 'update_flexible_filter',
      updatedMaxEtaMinutes: relaxedNumericAlt.etaMinutes,
    });
  }

  return {
    question,
    suggestedQuickReplies,
  };
}

/**
 * Deterministic 2-tier Pareto nondominated Smart Rescue engine.
 * NEVER relaxes hard safety/feasibility rules (city, is_open, diet, canonical allergens).
 */
export function runSmartRescue(input: SmartRescueInput): SmartRescueResult {
  const { restaurants, dishes, profile, flexible } = input;
  const now = input.now ?? new Date();

  const maxBudgetRupees = flexible?.maxBudgetRupees ?? profile.maxBudgetRupees ?? null;
  const maxEtaMinutes = flexible?.maxEtaMinutes ?? profile.maxEtaMinutes ?? null;
  const minSpiceLevel = flexible?.minSpiceLevel ?? profile.spicePreference?.min ?? null;
  const maxSpiceLevel = flexible?.maxSpiceLevel ?? profile.spicePreference?.max ?? null;
  const requestedDishName = flexible?.requestedDishName?.trim() || null;
  const requestedRestaurantName = flexible?.requestedRestaurantName?.trim() || null;
  const rawPreferredCuisine = flexible?.preferredCuisine?.trim() || null;
  const preferredCuisine =
    (rawPreferredCuisine
      ? normalizeCuisineOrInferFromQuery(rawPreferredCuisine) ?? rawPreferredCuisine
      : null) ?? inferCuisineFromDishName(requestedDishName);

  const userNorm = normalizeAllergens(profile.allergens ?? []);
  const allergenNote =
    userNorm.normalizedCanonical.length > 0
      ? ` • No ${userNorm.normalizedCanonical.join(', ')}`
      : '';
  const hardConstraintsPreserved: HardConstraintSummary = {
    city: profile.city,
    requireOpenRestaurant: true,
    diet: profile.diet,
    excludedAllergensCanonical: userNorm.normalizedCanonical,
    unmappedAllergens: userNorm.unmappedUserAllergens,
    lockedHardNote: `Locked: ${profile.city} • Open restaurants • ${formatDietLabel(profile.diet)}${allergenNote}`,
  };

  const flexibleConstraintsRequested: FlexibleConstraintInput = {
    maxBudgetRupees,
    maxEtaMinutes,
    preferredCuisine,
    minSpiceLevel,
    maxSpiceLevel,
    requestedDishName,
    requestedRestaurantName,
  };

  const { reason: triggerReason, explanation: triggerExplanation } = detectTriggerReason(
    input.triggerReason,
    restaurants,
    dishes,
    profile,
    preferredCuisine,
    requestedDishName,
    requestedRestaurantName
  );

  const restaurantMap = new Map<string, RestaurantRow>(restaurants.map((r) => [r.id, r]));

  // STEP 1: Strict Hard-Safety & Feasibility Filter
  const hardSafePool: Array<{ dish: DishRow; restaurant: RestaurantRow }> = [];
  for (const dish of dishes) {
    const restaurant = restaurantMap.get(dish.restaurant_id);
    if (!restaurant) {
      continue;
    }
    if (restaurant.city !== profile.city) {
      continue;
    }
    if (restaurant.is_open !== true) {
      continue;
    }
    if (!isDietCompatible(dish, profile.diet)) {
      continue;
    }
    const allergenEval = evaluateAllergens(dish, profile);
    if (allergenEval.matchedAllergens.length > 0 || allergenEval.metadataMissing) {
      continue;
    }
    hardSafePool.push({ dish, restaurant });
  }

  if (hardSafePool.length === 0) {
    return {
      triggered: true,
      triggerReason,
      triggerExplanation,
      hardConstraintsPreserved,
      flexibleConstraintsRequested,
      rescueTierUsed: 'none_possible',
      totalSafeCandidatesEvaluated: 0,
      paretoFrontierSize: 0,
      dominatedEliminatedCount: 0,
      alternatives: [],
      clarifyingQuestion: null,
      requiresExplicitUserApproval: true,
    };
  }

  // STEP 2: Two-Tier Partition (Numeric-only vs Preference Pivot)
  const tierAPool = hardSafePool.filter(({ dish, restaurant }) => {
    const cuisineOk = !preferredCuisine || equalsIgnoreCase(restaurant.cuisine, preferredCuisine);
    const minOk = minSpiceLevel === null || dish.spice_level >= minSpiceLevel;
    const maxOk = maxSpiceLevel === null || dish.spice_level <= maxSpiceLevel;
    return cuisineOk && minOk && maxOk;
  });

  const rescueTierUsed =
    tierAPool.length > 0 ? 'tier_a_numeric_only' : 'tier_b_preference_pivot';
  const activePool = tierAPool.length > 0 ? tierAPool : hardSafePool;

  // STEP 3: Compute 4D Objective Vector (budgetDelta, etaDelta, spiceDelta, cuisinePenalty)
  const evaluated: EvaluatedCandidate[] = activePool.map(({ dish, restaurant }) => {
    const eta = computeDishEta(dish, restaurant, profile);
    const budgetDelta =
      maxBudgetRupees !== null ? Math.max(0, Number(dish.price) - maxBudgetRupees) : 0;
    const etaDelta =
      maxEtaMinutes !== null ? Math.max(0, eta.totalEtaMinutes - maxEtaMinutes) : 0;
    const spiceDelta = computeSpiceDelta(dish.spice_level, minSpiceLevel, maxSpiceLevel);
    const cuisineMatched = !preferredCuisine || equalsIgnoreCase(restaurant.cuisine, preferredCuisine);
    const cuisinePenalty = computeCuisineAffinityPenalty(preferredCuisine, restaurant.cuisine);

    return {
      dish,
      restaurant,
      eta,
      budgetDelta,
      etaDelta,
      spiceDelta,
      cuisinePenalty,
      cuisineMatched,
      objectiveKey: `${budgetDelta}|${etaDelta}|${spiceDelta}|${cuisinePenalty}`,
    };
  });

  // STEP 4: Exact 4D Pareto Nondominance Filter
  const frontier = evaluated.filter(
    (candidate) =>
      !evaluated.some(
        (other) =>
          other !== candidate &&
          other.budgetDelta <= candidate.budgetDelta &&
          other.etaDelta <= candidate.etaDelta &&
          other.spiceDelta <= candidate.spiceDelta &&
          other.cuisinePenalty <= candidate.cuisinePenalty &&
          (other.budgetDelta < candidate.budgetDelta ||
            other.etaDelta < candidate.etaDelta ||
            other.spiceDelta < candidate.spiceDelta ||
            other.cuisinePenalty < candidate.cuisinePenalty)
      )
  );

  // STEP 5: Deterministic Tie-Break Deduplication & 2-3 Archetype Selection
  const bestByVector = new Map<string, EvaluatedCandidate>();
  for (const candidate of frontier) {
    const existing = bestByVector.get(candidate.objectiveKey);
    if (!existing || compareQualityTieBreak(candidate, existing) < 0) {
      bestByVector.set(candidate.objectiveKey, candidate);
    }
  }

  const uniqueFrontier = [...bestByVector.values()];
  const selectedSlots: Array<{ candidate: EvaluatedCandidate; archetype: RescueArchetype }> = [];
  const usedDishIds = new Set<string>();

  if (uniqueFrontier.length >= 2) {
    const budgetSorted = [...uniqueFrontier].sort(
      (a, b) =>
        a.budgetDelta - b.budgetDelta ||
        a.etaDelta - b.etaDelta ||
        a.spiceDelta - b.spiceDelta ||
        a.cuisinePenalty - b.cuisinePenalty ||
        compareQualityTieBreak(a, b)
    );
    const slot1 = budgetSorted[0];
    if (slot1) {
      selectedSlots.push({ candidate: slot1, archetype: 'budget_preserving' });
      usedDishIds.add(slot1.dish.id);
    }

    const etaPool = uniqueFrontier.filter((c) => !usedDishIds.has(c.dish.id));
    etaPool.sort(
      (a, b) =>
        a.etaDelta - b.etaDelta ||
        a.budgetDelta - b.budgetDelta ||
        a.spiceDelta - b.spiceDelta ||
        a.cuisinePenalty - b.cuisinePenalty ||
        compareQualityTieBreak(a, b)
    );
    const slot2 = etaPool[0];
    if (slot2) {
      selectedSlots.push({ candidate: slot2, archetype: 'fastest_eta' });
      usedDishIds.add(slot2.dish.id);
    }

    const kneePool = uniqueFrontier.filter((c) => !usedDishIds.has(c.dish.id));
    kneePool.sort(
      (a, b) =>
        computeNormalizedL1Score(a, maxBudgetRupees, maxEtaMinutes) -
          computeNormalizedL1Score(b, maxBudgetRupees, maxEtaMinutes) ||
        compareQualityTieBreak(a, b)
    );
    const slot3 = kneePool[0];
    if (slot3) {
      const slot3Archetype: RescueArchetype =
        rescueTierUsed === 'tier_b_preference_pivot' && !slot3.cuisineMatched
          ? 'safe_cuisine_substitute'
          : 'balanced_knee';
      selectedSlots.push({ candidate: slot3, archetype: slot3Archetype });
      usedDishIds.add(slot3.dish.id);
    }
  } else {
    const primary = uniqueFrontier[0];
    if (primary) {
      const primaryArchetype: RescueArchetype =
        rescueTierUsed === 'tier_b_preference_pivot' && !primary.cuisineMatched
          ? 'safe_cuisine_substitute'
          : 'balanced_knee';
      selectedSlots.push({ candidate: primary, archetype: primaryArchetype });
      usedDishIds.add(primary.dish.id);

      if (frontier.length > 1) {
        const remainingForBudget = frontier
          .filter((c) => !usedDishIds.has(c.dish.id))
          .sort(
            (a, b) =>
              a.dish.price - b.dish.price ||
              a.eta.totalEtaMinutes - b.eta.totalEtaMinutes ||
              compareQualityTieBreak(a, b)
          );
        const budgetPick = remainingForBudget[0];
        if (budgetPick) {
          selectedSlots.push({ candidate: budgetPick, archetype: 'budget_preserving' });
          usedDishIds.add(budgetPick.dish.id);
        }

        const remainingForEta = frontier
          .filter((c) => !usedDishIds.has(c.dish.id))
          .sort(
            (a, b) =>
              a.eta.totalEtaMinutes - b.eta.totalEtaMinutes ||
              a.dish.price - b.dish.price ||
              compareQualityTieBreak(a, b)
          );
        const fastestPick = remainingForEta[0];
        if (fastestPick) {
          selectedSlots.push({ candidate: fastestPick, archetype: 'fastest_eta' });
          usedDishIds.add(fastestPick.dish.id);
        }
      }
    }
  }

  const effectiveProfile: UserConstraintProfile = {
    ...profile,
    maxBudgetRupees,
    maxEtaMinutes,
    spicePreference:
      minSpiceLevel !== null || maxSpiceLevel !== null
        ? {
            min: minSpiceLevel ?? undefined,
            max: maxSpiceLevel ?? undefined,
          }
        : profile.spicePreference,
  };

  const alternatives: SmartRescueAlternative[] = selectedSlots.map(({ candidate, archetype }, idx) => {
    const tradeoff = buildTradeoffDelta(
      candidate,
      maxBudgetRupees,
      maxEtaMinutes,
      preferredCuisine
    );
    const safetyPassport = buildDishSafetyPassport({
      dish: candidate.dish,
      restaurant: candidate.restaurant,
      profile: effectiveProfile,
      scope: 'search_result',
      now,
    });

    const whySuggested = `${ARCHETYPE_LABELS[archetype]}: ${candidate.dish.name} from ${candidate.restaurant.name} (${candidate.restaurant.cuisine}, ★${candidate.dish.rating}) at ₹${candidate.dish.price}, ${candidate.eta.totalEtaMinutes} min ETA (${tradeoff.explanation}).`;

    return {
      rank: idx + 1,
      archetype,
      archetypeLabel: ARCHETYPE_LABELS[archetype],
      dishId: candidate.dish.id,
      dishName: candidate.dish.name,
      restaurantId: candidate.restaurant.id,
      restaurantName: candidate.restaurant.name,
      cuisine: candidate.restaurant.cuisine,
      priceRupees: candidate.dish.price,
      etaMinutes: candidate.eta.totalEtaMinutes,
      rating: candidate.dish.rating,
      spiceLevel: candidate.dish.spice_level,
      tradeoff,
      safetyPassport,
      whySuggested,
    };
  });

  const clarifyingQuestion = buildClarifyingQuestion(
    alternatives,
    profile,
    maxBudgetRupees,
    maxEtaMinutes,
    triggerReason,
    preferredCuisine
  );

  return {
    triggered: true,
    triggerReason,
    triggerExplanation,
    hardConstraintsPreserved,
    flexibleConstraintsRequested,
    rescueTierUsed,
    totalSafeCandidatesEvaluated: evaluated.length,
    paretoFrontierSize: frontier.length,
    dominatedEliminatedCount: evaluated.length - frontier.length,
    alternatives,
    clarifyingQuestion,
    requiresExplicitUserApproval: true,
  };
}
