import { createHash } from 'node:crypto';
import type { CityName, DietaryMode, DishRow, RestaurantRow } from '@/lib/database/types';
import {
  ALLERGEN_ALIAS_MAP,
  ALLERGEN_CLEAR_HEADLINE,
  CITY_DEFAULT_COORDINATES,
  CROSS_CONTAMINATION_NOTICE,
  DEFAULT_DATA_LIMITATIONS,
  DELIVERY_FEE_RUPEES,
  DISH_NAME_ALLERGEN_HEURISTICS,
  DISPATCH_BUFFER_MINUTES,
  EARTH_RADIUS_KM,
  HIGH_VALUE_THRESHOLD_RUPEES,
  PASSPORT_TTL_MS,
  PROHIBITED_SAFETY_COPY_PATTERNS,
  URBAN_TRAVEL_SPEED_KMH,
} from './constants';
import type {
  AllergenEvaluation,
  CanonicalAllergen,
  CartPassportInput,
  CartSafetyPassport,
  DishPassportInput,
  EtaBreakdown,
  NormalizedAllergenResult,
  PassportStalenessMetadata,
  SafetyCheckItem,
  SafetyCheckStatus,
  SafetyPassport,
  SafetyPassportScope,
  StalenessEvaluationInput,
  StalenessEvaluationResult,
  UserConstraintProfile,
} from './types';

function sha256Hex(payload: string): string {
  return createHash('sha256').update(payload).digest('hex');
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Verifies text never uses prohibited absolute allergen guarantees such as
 * "Guaranteed allergy-safe", "100% allergen-free", "Certified safe", or "Zero risk".
 * Returns true when compliant; false if any prohibited phrase is present.
 */
export function assertNoProhibitedSafetyCopy(text: string): boolean {
  return !PROHIBITED_SAFETY_COPY_PATTERNS.some((pattern) => pattern.test(text));
}

function lookupCanonicalAllergen(rawToken: string): CanonicalAllergen | null {
  const spaceNormalized = rawToken.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!spaceNormalized) {
    return null;
  }
  const underscoreNormalized = spaceNormalized.replace(/[\s-]+/g, '_');
  return ALLERGEN_ALIAS_MAP[underscoreNormalized] ?? ALLERGEN_ALIAS_MAP[spaceNormalized] ?? null;
}

/**
 * Deterministically maps raw user or dish allergen strings onto the 7 canonical tags
 * while preserving any unmapped allergens for conservative blocking/warning.
 */
export function normalizeAllergens(rawAllergens: ReadonlyArray<string>): NormalizedAllergenResult {
  const declaredRaw: string[] = [];
  const canonicalSet = new Set<CanonicalAllergen>();
  const unmappedSet = new Set<string>();

  for (const item of rawAllergens) {
    if (typeof item !== 'string') {
      continue;
    }
    const trimmed = item.trim();
    if (!trimmed) {
      continue;
    }
    declaredRaw.push(trimmed);
    const mapped = lookupCanonicalAllergen(trimmed);
    if (mapped) {
      canonicalSet.add(mapped);
    } else {
      unmappedSet.add(trimmed.toLowerCase());
    }
  }

  return {
    declaredRaw,
    normalizedCanonical: [...canonicalSet].sort(),
    unmappedUserAllergens: [...unmappedSet].sort(),
  };
}

/**
 * Defense-in-depth heuristic inspecting dish names for obvious allergen tokens
 * (e.g., "Prawn", "Paneer", "Peanut", "Egg", "Kaju").
 */
export function detectDishNameHeuristicAllergens(dishName: string): CanonicalAllergen[] {
  const found = new Set<CanonicalAllergen>();
  for (const rule of DISH_NAME_ALLERGEN_HEURISTICS) {
    if (rule.pattern.test(dishName)) {
      found.add(rule.allergen);
    }
  }
  return [...found].sort();
}

/**
 * Evaluates dish allergen tags + name heuristics against a user's declared allergens.
 */
export function evaluateAllergens(
  dish: DishRow,
  profile: Pick<UserConstraintProfile, 'allergens'>
): AllergenEvaluation {
  const userNorm = normalizeAllergens(profile.allergens ?? []);
  const metadataMissing = !Array.isArray(dish.allergens);

  const dishListedAllergens = metadataMissing
    ? []
    : dish.allergens
        .filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0)
        .map((tag) => tag.trim());

  const dishNorm = normalizeAllergens(dishListedAllergens);
  const dishCanonicalSet = new Set<CanonicalAllergen>(dishNorm.normalizedCanonical);
  const nameHeuristicTags = detectDishNameHeuristicAllergens(dish.name);
  const nameHeuristicSet = new Set<CanonicalAllergen>(nameHeuristicTags);

  const nameHeuristicWarnings = metadataMissing
    ? nameHeuristicTags
    : nameHeuristicTags.filter((tag) => !dishCanonicalSet.has(tag));

  const matchedListed = userNorm.normalizedCanonical.filter((tag) => dishCanonicalSet.has(tag));
  const matchedHeuristicOnly = userNorm.normalizedCanonical.filter(
    (tag) => !dishCanonicalSet.has(tag) && nameHeuristicSet.has(tag)
  );
  const matchedAllergens = [...new Set([...matchedListed, ...matchedHeuristicOnly])].sort();

  let status: SafetyCheckStatus;
  let headline: string;

  if (matchedAllergens.length > 0) {
    status = 'fail';
    headline =
      matchedListed.length > 0
        ? `Blocked: matches listed allergen (${matchedAllergens.join(', ')})`
        : `Blocked: dish name indicates allergen (${matchedAllergens.join(', ')})`;
  } else if (metadataMissing && userNorm.declaredRaw.length > 0) {
    status = 'unknown';
    headline = 'Unverified: dish allergen metadata missing';
  } else if (userNorm.unmappedUserAllergens.length > 0) {
    status = 'unknown';
    headline = `Unverified: ${userNorm.unmappedUserAllergens.join(', ')} not tracked in menu metadata`;
  } else if (nameHeuristicWarnings.length > 0) {
    status = 'warn';
    headline = `Warning: dish name suggests unlisted ${nameHeuristicWarnings.join(', ')}`;
  } else {
    status = 'pass';
    headline = ALLERGEN_CLEAR_HEADLINE;
  }

  return {
    declaredRaw: userNorm.declaredRaw,
    normalizedCanonical: userNorm.normalizedCanonical,
    unmappedUserAllergens: userNorm.unmappedUserAllergens,
    dishListedAllergens,
    matchedAllergens,
    nameHeuristicWarnings,
    metadataMissing,
    status,
    headline,
  };
}

/**
 * Pure boolean dietary compatibility predicate across all 4 user dietary modes.
 */
export function isDietCompatible(dish: DishRow, diet: DietaryMode): boolean {
  switch (diet) {
    case 'veg':
      return dish.veg_type === 'veg';
    case 'jain':
      return dish.veg_type === 'veg' && dish.jain_friendly === true;
    case 'eggetarian':
      return dish.veg_type === 'veg' || dish.veg_type === 'egg';
    case 'nonveg':
      return true;
  }
}

interface DietEvaluationBreakdown {
  baseDietPass: boolean;
  jainPass: boolean;
  dietSummary: string;
  jainSummary: string;
}

function evaluateDietDetails(dish: DishRow, diet: DietaryMode): DietEvaluationBreakdown {
  switch (diet) {
    case 'veg':
      return {
        baseDietPass: dish.veg_type === 'veg',
        jainPass: dish.veg_type === 'veg' && dish.jain_friendly === true,
        dietSummary:
          dish.veg_type === 'veg'
            ? 'Vegetarian dish (veg_type: veg)'
            : `Not vegetarian (dish is ${dish.veg_type})`,
        jainSummary: dish.jain_friendly ? 'Jain-friendly' : 'Not Jain-friendly',
      };
    case 'jain': {
      const baseDietPass = dish.veg_type === 'veg';
      const jainPass = baseDietPass && dish.jain_friendly === true;
      return {
        baseDietPass,
        jainPass,
        dietSummary: baseDietPass
          ? 'Vegetarian base satisfied (veg_type: veg)'
          : `Incompatible with Jain diet (dish is ${dish.veg_type})`,
        jainSummary: jainPass
          ? 'Verified Jain-friendly (veg_type: veg, jain_friendly: true)'
          : baseDietPass
            ? 'Vegetarian, but NOT Jain-friendly (contains onion/garlic/root veg)'
            : `Incompatible with Jain diet (dish is ${dish.veg_type}, jain_friendly: ${String(dish.jain_friendly)})`,
      };
    }
    case 'eggetarian': {
      const baseDietPass = dish.veg_type === 'veg' || dish.veg_type === 'egg';
      return {
        baseDietPass,
        jainPass: dish.veg_type === 'veg' && dish.jain_friendly === true,
        dietSummary: baseDietPass
          ? `Allowed under eggetarian diet (veg_type: ${dish.veg_type})`
          : `Incompatible with eggetarian diet (dish is ${dish.veg_type})`,
        jainSummary: dish.jain_friendly ? 'Jain-friendly' : 'Not Jain-friendly',
      };
    }
    case 'nonveg':
      return {
        baseDietPass: true,
        jainPass: dish.veg_type === 'veg' && dish.jain_friendly === true,
        dietSummary: `Allowed under non-veg diet (veg_type: ${dish.veg_type})`,
        jainSummary: dish.jain_friendly ? 'Jain-friendly' : 'Not Jain-friendly',
      };
  }
}

/**
 * Computes exact Haversine great-circle distance in kilometers using EARTH_RADIUS_KM = 6371.0.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);

  const a =
    sinHalfLat * sinHalfLat +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * sinHalfLng * sinHalfLng;
  const clampedA = Math.min(1, Math.max(0, a));
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));
}

function resolveDeliveryCoordinates(
  profile: Pick<UserConstraintProfile, 'city' | 'deliveryLat' | 'deliveryLng'>,
  fallbackCity: CityName
): { lat: number; lng: number; originCity: CityName; usedCityCentroidFallback: boolean } {
  if (
    typeof profile.deliveryLat === 'number' &&
    Number.isFinite(profile.deliveryLat) &&
    typeof profile.deliveryLng === 'number' &&
    Number.isFinite(profile.deliveryLng)
  ) {
    return {
      lat: profile.deliveryLat,
      lng: profile.deliveryLng,
      originCity: profile.city,
      usedCityCentroidFallback: false,
    };
  }

  const originCity = profile.city in CITY_DEFAULT_COORDINATES ? profile.city : fallbackCity;
  const coords = CITY_DEFAULT_COORDINATES[originCity];
  return {
    lat: coords.lat,
    lng: coords.lng,
    originCity,
    usedCityCentroidFallback: true,
  };
}

/**
 * Computes deterministic delivery ETA: prep_minutes + ceil((distanceKm / 25) * 60) + 2 min buffer.
 */
export function computeDishEta(
  dish: DishRow,
  restaurant: RestaurantRow,
  profile: Pick<UserConstraintProfile, 'city' | 'deliveryLat' | 'deliveryLng'>
): EtaBreakdown {
  const target = resolveDeliveryCoordinates(profile, restaurant.city);
  const rawDistanceKm = haversineDistanceKm(target.lat, target.lng, restaurant.lat, restaurant.lng);
  const travelMinutes = Math.ceil((rawDistanceKm / URBAN_TRAVEL_SPEED_KMH) * 60);
  const prepMinutes = Number(dish.prep_minutes);
  const totalEtaMinutes = prepMinutes + travelMinutes + DISPATCH_BUFFER_MINUTES;

  return {
    prepMinutes,
    distanceKm: Math.round(rawDistanceKm * 100) / 100,
    travelMinutes,
    dispatchBufferMinutes: DISPATCH_BUFFER_MINUTES,
    totalEtaMinutes,
    originCity: target.originCity,
    usedCityCentroidFallback: target.usedCityCentroidFallback,
    targetLat: target.lat,
    targetLng: target.lng,
  };
}

/**
 * Computes canonical SHA-256 hash of cart restaurant + sorted line items.
 */
export function computeCartHash(
  restaurantId: string | null,
  items: ReadonlyArray<{ dishId: string; quantity: number; unitPriceRupees: number }>
): string {
  const canonicalItems = items
    .map((item) => ({
      dishId: item.dishId,
      quantity: Math.floor(item.quantity),
      unitPriceRupees: Number(item.unitPriceRupees),
    }))
    .sort(
      (a, b) =>
        a.dishId.localeCompare(b.dishId) ||
        a.unitPriceRupees - b.unitPriceRupees ||
        a.quantity - b.quantity
    );

  return sha256Hex(
    JSON.stringify({
      restaurantId: restaurantId ?? null,
      items: canonicalItems,
    })
  );
}

/**
 * Computes canonical SHA-256 hash of user safety and target preferences.
 */
export function computePreferencesHash(profile: UserConstraintProfile): string {
  const allergenNorm = normalizeAllergens(profile.allergens ?? []);
  const canonicalAllergens = [
    ...new Set([...allergenNorm.normalizedCanonical, ...allergenNorm.unmappedUserAllergens]),
  ].sort();

  return sha256Hex(
    JSON.stringify({
      city: profile.city,
      diet: profile.diet,
      allergens: canonicalAllergens,
      maxBudgetRupees: profile.maxBudgetRupees ?? null,
      maxEtaMinutes: profile.maxEtaMinutes ?? null,
      deliveryLat: profile.deliveryLat ?? null,
      deliveryLng: profile.deliveryLng ?? null,
      spiceMin: profile.spicePreference?.min ?? null,
      spiceMax: profile.spicePreference?.max ?? null,
    })
  );
}

/**
 * Computes cryptographic binding signature across scope, version, cart hash, and preference hash.
 */
export function computePassportSignature(
  scope: SafetyPassportScope,
  cartVersion: number,
  cartHash: string,
  preferencesHash: string
): string {
  return sha256Hex(`${scope}:${cartVersion}:${cartHash}:${preferencesHash}`);
}

/**
 * Evaluates whether a previously generated SafetyPassport or CartSafetyPassport has become stale
 * due to cart version/hash drift, preference hash drift, or exceeding the 15-minute TTL.
 */
export function evaluatePassportStaleness(
  input: StalenessEvaluationInput
): StalenessEvaluationResult {
  const ttlMs = input.ttlMs ?? PASSPORT_TTL_MS;
  const nowMs = (input.now ?? new Date()).getTime();
  const generatedMs = Date.parse(input.passport.staleness.passportGeneratedAt);
  const ageMs = Number.isNaN(generatedMs) ? Number.POSITIVE_INFINITY : Math.max(0, nowMs - generatedMs);

  const staleReasons: string[] = [];

  if (
    input.currentCartVersion !== undefined &&
    input.currentCartVersion !== input.passport.staleness.cartVersion
  ) {
    staleReasons.push('Cart was modified after passport generation');
  }

  if (
    input.currentCartHash !== undefined &&
    input.currentCartHash !== input.passport.staleness.cartHash
  ) {
    staleReasons.push('Cart items or quantities changed');
  }

  if (
    input.currentPreferencesHash !== undefined &&
    input.currentPreferencesHash !== input.passport.staleness.preferencesHash
  ) {
    staleReasons.push('Dietary, allergen, city, budget, or ETA preferences changed');
  }

  if (Number.isNaN(generatedMs) || ageMs > ttlMs) {
    staleReasons.push('Passport expired (>15 min); restaurant availability re-check required');
  }

  return {
    isStale: staleReasons.length > 0,
    staleReasons,
    ageMs,
  };
}

function summarizeCheckGroups(checks: ReadonlyArray<SafetyCheckItem>): {
  passedChecks: SafetyCheckItem[];
  failedChecks: SafetyCheckItem[];
  warningChecks: SafetyCheckItem[];
  overallStatus: SafetyCheckStatus;
  hasHardBlocker: boolean;
} {
  const passedChecks = checks.filter((c) => c.status === 'pass');
  const failedChecks = checks.filter((c) => c.status === 'fail');
  const warningChecks = checks.filter((c) => c.status === 'warn' || c.status === 'unknown');

  const hasFail = failedChecks.length > 0;
  const hasUnknown = checks.some((c) => c.status === 'unknown');
  const hasWarn = checks.some((c) => c.status === 'warn');

  let overallStatus: SafetyCheckStatus = 'pass';
  if (hasFail) {
    overallStatus = 'fail';
  } else if (hasUnknown) {
    overallStatus = 'unknown';
  } else if (hasWarn) {
    overallStatus = 'warn';
  }

  const hasHardBlocker = checks.some(
    (c) => c.hardConstraint && (c.status === 'fail' || c.status === 'unknown')
  );

  return {
    passedChecks,
    failedChecks,
    warningChecks,
    overallStatus,
    hasHardBlocker,
  };
}

function buildDataLimitations(
  allergenEvaluation: AllergenEvaluation,
  eta: EtaBreakdown | null
): string[] {
  const limitations: string[] = [];

  if (allergenEvaluation.unmappedUserAllergens.length > 0) {
    limitations.push(
      `Dataset only tracks peanut, tree_nut, dairy, gluten, soy, egg, shellfish. '${allergenEvaluation.unmappedUserAllergens.join(', ')}' cannot be verified.`
    );
  }

  if (allergenEvaluation.metadataMissing) {
    limitations.push('Dish allergen metadata is missing or malformed; allergen safety cannot be verified.');
  }

  if (eta?.usedCityCentroidFallback) {
    limitations.push(
      `Using ${eta.originCity} city-center default coordinates because no custom delivery coordinates were provided.`
    );
  }

  for (const item of DEFAULT_DATA_LIMITATIONS) {
    limitations.push(item);
  }

  return limitations;
}

/**
 * Generates a deterministic SafetyPassport for a single dish, search result, or cart item.
 */
export function buildDishSafetyPassport(input: DishPassportInput): SafetyPassport {
  const { dish, restaurant, profile } = input;
  const scope = input.scope ?? 'dish';
  const quantity = Math.max(1, Math.floor(input.quantity ?? 1));
  const unitPriceRupees = Number(dish.price);
  const lineTotalRupees = unitPriceRupees * quantity + DELIVERY_FEE_RUPEES;
  const now = input.now ?? new Date();

  const eta = computeDishEta(dish, restaurant, profile);
  const allergenEvaluation = evaluateAllergens(dish, profile);
  const dietDetails = evaluateDietDetails(dish, profile.diet);

  const checks: SafetyCheckItem[] = [];

  // 1. City match (hard)
  const cityPass = restaurant.city === profile.city;
  checks.push({
    id: `${dish.id}:city_match`,
    category: 'city_match',
    label: 'City Match',
    status: cityPass ? 'pass' : 'fail',
    hardConstraint: true,
    summary: cityPass
      ? `Matches active city (${profile.city})`
      : `Outside selected city (${restaurant.city} vs ${profile.city})`,
    expected: profile.city,
    actual: restaurant.city,
  });

  // 2. Restaurant availability (hard, strictly is_open)
  const isOpen = restaurant.is_open === true;
  checks.push({
    id: `${dish.id}:restaurant_availability`,
    category: 'restaurant_availability',
    label: 'Restaurant Availability',
    status: isOpen ? 'pass' : 'fail',
    hardConstraint: true,
    summary: isOpen ? 'Restaurant is open for orders' : 'Restaurant is currently closed',
    detail: `is_open=${String(isOpen)} (hours: ${restaurant.open_hours})`,
    expected: 'is_open: true',
    actual: `is_open: ${String(isOpen)}`,
  });

  // 3. Dietary compatibility (hard)
  checks.push({
    id: `${dish.id}:dietary_compatibility`,
    category: 'dietary_compatibility',
    label: 'Dietary Compatibility',
    status: dietDetails.baseDietPass ? 'pass' : 'fail',
    hardConstraint: true,
    summary: dietDetails.dietSummary,
    expected: profile.diet,
    actual: dish.veg_type,
  });

  // 4. Explicit Jain check when profile.diet === 'jain' (hard)
  if (profile.diet === 'jain') {
    checks.push({
      id: `${dish.id}:jain_compatibility`,
      category: 'jain_compatibility',
      label: 'Jain Compatibility',
      status: dietDetails.jainPass ? 'pass' : 'fail',
      hardConstraint: true,
      summary: dietDetails.jainSummary,
      expected: 'veg_type=veg & jain_friendly=true',
      actual: `veg_type=${dish.veg_type}, jain_friendly=${String(dish.jain_friendly)}`,
    });
  }

  // 5. Allergen intersection (hard)
  const allergenDetail =
    allergenEvaluation.declaredRaw.length > 0
      ? `Checked ${allergenEvaluation.declaredRaw.length} declared allergen(s) [${allergenEvaluation.declaredRaw.join(', ')}] against listed menu tags [${allergenEvaluation.dishListedAllergens.join(', ') || 'none'}].`
      : `No user allergens declared; listed menu allergens: [${allergenEvaluation.dishListedAllergens.join(', ') || 'none'}].`;

  checks.push({
    id: `${dish.id}:allergen_check`,
    category: 'allergen_check',
    label: 'Allergen Check',
    status: allergenEvaluation.status,
    hardConstraint: true,
    summary: allergenEvaluation.headline,
    detail: allergenDetail,
    expected:
      allergenEvaluation.declaredRaw.length > 0
        ? `Exclude: ${allergenEvaluation.declaredRaw.join(', ')}`
        : 'None declared',
    actual: allergenEvaluation.dishListedAllergens.join(', ') || 'none listed',
  });

  // 6. Metadata integrity
  const hasValidNumbers =
    Number.isFinite(unitPriceRupees) &&
    unitPriceRupees >= 0 &&
    Number.isFinite(eta.prepMinutes) &&
    Number.isFinite(restaurant.lat) &&
    Number.isFinite(restaurant.lng);
  const metadataBlock =
    !hasValidNumbers ||
    (allergenEvaluation.metadataMissing && allergenEvaluation.declaredRaw.length > 0);
  checks.push({
    id: `${dish.id}:metadata_integrity`,
    category: 'metadata_integrity',
    label: 'Catalog Metadata Integrity',
    status: metadataBlock ? 'unknown' : 'pass',
    hardConstraint: metadataBlock,
    summary: metadataBlock
      ? 'Required menu or allergen metadata is missing'
      : `Verified structured dish & coordinate fields (spice_level: ${dish.spice_level})`,
  });

  // 7. Spice preference (flexible)
  if (
    profile.spicePreference &&
    (profile.spicePreference.min !== undefined || profile.spicePreference.max !== undefined)
  ) {
    const minSpice = profile.spicePreference.min ?? 0;
    const maxSpice = profile.spicePreference.max ?? 5;
    const spiceMatch = dish.spice_level >= minSpice && dish.spice_level <= maxSpice;
    checks.push({
      id: `${dish.id}:spice_match`,
      category: 'spice_match',
      label: 'Spice Preference',
      status: spiceMatch ? 'pass' : 'warn',
      hardConstraint: false,
      summary: spiceMatch
        ? `Spice level ${dish.spice_level}/5 matches target (${minSpice}–${maxSpice})`
        : `Spice level ${dish.spice_level}/5 is outside target (${minSpice}–${maxSpice})`,
      expected: `${minSpice}..${maxSpice}`,
      actual: String(dish.spice_level),
    });
  }

  // 8. Budget comparison (flexible)
  if (profile.maxBudgetRupees !== undefined && profile.maxBudgetRupees !== null) {
    const withinBudget = lineTotalRupees <= profile.maxBudgetRupees;
    const delta = lineTotalRupees - profile.maxBudgetRupees;
    checks.push({
      id: `${dish.id}:budget_comparison`,
      category: 'budget_comparison',
      label: 'Budget Check',
      status: withinBudget ? 'pass' : 'warn',
      hardConstraint: false,
      summary: withinBudget
        ? `₹${lineTotalRupees} ≤ ₹${profile.maxBudgetRupees} budget`
        : `₹${lineTotalRupees} exceeds ₹${profile.maxBudgetRupees} budget by +₹${delta}`,
      detail: `${quantity} × ₹${unitPriceRupees} + ₹${DELIVERY_FEE_RUPEES} delivery fee = ₹${lineTotalRupees}`,
      expected: `≤ ₹${profile.maxBudgetRupees}`,
      actual: `₹${lineTotalRupees}`,
    });
  }

  // 9. Delivery ETA comparison (flexible)
  if (profile.maxEtaMinutes !== undefined && profile.maxEtaMinutes !== null) {
    const onTime = eta.totalEtaMinutes <= profile.maxEtaMinutes;
    const delta = eta.totalEtaMinutes - profile.maxEtaMinutes;
    checks.push({
      id: `${dish.id}:eta_comparison`,
      category: 'eta_comparison',
      label: 'Delivery ETA Check',
      status: onTime ? 'pass' : 'warn',
      hardConstraint: false,
      summary: onTime
        ? `${eta.totalEtaMinutes} min ≤ ${profile.maxEtaMinutes} min target`
        : `${eta.totalEtaMinutes} min exceeds ${profile.maxEtaMinutes} min target (+${delta} min)`,
      detail: `${eta.prepMinutes}m prep + ${eta.travelMinutes}m travel (${eta.distanceKm} km) + ${eta.dispatchBufferMinutes}m dispatch = ${eta.totalEtaMinutes}m`,
      expected: `≤ ${profile.maxEtaMinutes} min`,
      actual: `${eta.totalEtaMinutes} min`,
    });
  }

  // 10. High-value second confirmation warning (> ₹2,000)
  if (lineTotalRupees > HIGH_VALUE_THRESHOLD_RUPEES) {
    checks.push({
      id: `${dish.id}:high_value_threshold`,
      category: 'high_value_threshold',
      label: 'High-Value Threshold',
      status: 'warn',
      hardConstraint: false,
      summary: `Line total ₹${lineTotalRupees} exceeds ₹${HIGH_VALUE_THRESHOLD_RUPEES} — two-stage confirmation required`,
      expected: `≤ ₹${HIGH_VALUE_THRESHOLD_RUPEES} single-confirm`,
      actual: `₹${lineTotalRupees}`,
    });
  }

  const { passedChecks, failedChecks, warningChecks, overallStatus, hasHardBlocker } =
    summarizeCheckGroups(checks);

  const cartVersion = input.cartVersion ?? 0;
  const cartHash =
    input.cartHash ??
    computeCartHash(restaurant.id, [{ dishId: dish.id, quantity, unitPriceRupees }]);
  const preferencesHash = computePreferencesHash(profile);
  const passportSignature = computePassportSignature(
    scope,
    cartVersion,
    cartHash,
    preferencesHash
  );

  const staleness: PassportStalenessMetadata = {
    cartVersion,
    cartHash,
    preferencesHash,
    passportSignature,
    passportGeneratedAt: now.toISOString(),
    isStale: false,
    staleReasons: [],
  };

  return {
    passportId: `SP-${dish.id}-${passportSignature.slice(0, 6)}`,
    scope,
    overallStatus,
    isOrderable: !hasHardBlocker && isOpen,
    dishId: dish.id,
    dishName: dish.name,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    restaurantCity: restaurant.city,
    restaurantIsOpen: isOpen,
    vegType: dish.veg_type,
    jainFriendly: dish.jain_friendly,
    spiceLevel: dish.spice_level,
    unitPriceRupees,
    quantity,
    lineTotalRupees,
    eta,
    allergenEvaluation,
    checks,
    passedChecks,
    failedChecks,
    warningChecks,
    dataLimitations: buildDataLimitations(allergenEvaluation, eta),
    staleness,
  };
}

/**
 * Generates an aggregate CartSafetyPassport across all cart lines, enforcing
 * zero hidden fees, exact > ₹2,000 second-confirm threshold, single-restaurant
 * integrity, and hash/TTL staleness verification.
 */
export function buildCartSafetyPassport(input: CartPassportInput): CartSafetyPassport {
  const scope = input.scope ?? 'cart';
  const cartVersion = input.cartVersion ?? 0;
  const now = input.now ?? new Date();
  const passportGeneratedAt = input.generatedAt ?? now.toISOString();
  const validItems = input.items.filter((item) => Math.floor(item.quantity) > 0);
  const preferencesHash = computePreferencesHash(input.profile);

  if (validItems.length === 0) {
    const emptyCartHash = computeCartHash(null, []);
    const passportSignature = computePassportSignature(
      scope,
      cartVersion,
      emptyCartHash,
      preferencesHash
    );
    const emptyCheck: SafetyCheckItem = {
      id: 'cart:non_empty',
      category: 'metadata_integrity',
      label: 'Cart Items',
      status: 'fail',
      hardConstraint: true,
      summary: 'Cart is empty',
    };
    const staleness: PassportStalenessMetadata = {
      cartVersion,
      cartHash: emptyCartHash,
      preferencesHash,
      passportSignature,
      passportGeneratedAt,
      isStale: false,
      staleReasons: [],
    };
    return {
      passportId: `CSP-v${cartVersion}-${passportSignature.slice(0, 6)}`,
      scope,
      overallStatus: 'fail',
      isCheckoutAllowed: false,
      requiresSecondConfirm: false,
      cartId: input.cartId ?? null,
      restaurantId: null,
      restaurantName: null,
      itemCount: 0,
      totalQuantity: 0,
      totalRupees: 0,
      budgetLimitRupees: input.profile.maxBudgetRupees ?? null,
      budgetDeltaRupees: null,
      maxItemEtaMinutes: 0,
      targetEtaMinutes: input.profile.maxEtaMinutes ?? null,
      etaDeltaMinutes: null,
      perItemPassports: [],
      checks: [emptyCheck],
      passedChecks: [],
      failedChecks: [emptyCheck],
      warningChecks: [],
      dataLimitations: [...DEFAULT_DATA_LIMITATIONS],
      crossContaminationNotice: CROSS_CONTAMINATION_NOTICE,
      staleness,
    };
  }

  const uniqueRestaurants = new Map<string, RestaurantRow>();
  for (const line of validItems) {
    uniqueRestaurants.set(line.restaurant.id, line.restaurant);
  }
  const singleRestaurantMode = uniqueRestaurants.size === 1;
  const primaryRestaurant = singleRestaurantMode ? [...uniqueRestaurants.values()][0] ?? null : null;

  const cartHash = computeCartHash(
    primaryRestaurant ? primaryRestaurant.id : 'MIXED_RESTAURANTS',
    validItems.map((item) => ({
      dishId: item.dish.id,
      quantity: Math.floor(item.quantity),
      unitPriceRupees: Number(item.dish.price),
    }))
  );

  const perItemPassports = validItems.map((item) =>
    buildDishSafetyPassport({
      dish: item.dish,
      restaurant: item.restaurant,
      profile: input.profile,
      scope: 'cart_item',
      quantity: Math.floor(item.quantity),
      cartVersion,
      cartHash,
      now,
    })
  );

  const totalRupees =
    perItemPassports.reduce((sum, p) => sum + p.lineTotalRupees, 0) + DELIVERY_FEE_RUPEES;
  const totalQuantity = perItemPassports.reduce((sum, p) => sum + p.quantity, 0);
  const maxItemEtaMinutes = Math.max(...perItemPassports.map((p) => p.eta.totalEtaMinutes));
  const requiresSecondConfirm = totalRupees > HIGH_VALUE_THRESHOLD_RUPEES;

  const budgetLimitRupees = input.profile.maxBudgetRupees ?? null;
  const budgetDeltaRupees =
    budgetLimitRupees !== null ? totalRupees - budgetLimitRupees : null;

  const targetEtaMinutes = input.profile.maxEtaMinutes ?? null;
  const etaDeltaMinutes =
    targetEtaMinutes !== null ? maxItemEtaMinutes - targetEtaMinutes : null;

  const checks: SafetyCheckItem[] = [];

  // 1. Single-restaurant integrity
  checks.push({
    id: 'cart:single_restaurant',
    category: 'metadata_integrity',
    label: 'Single-Restaurant Cart',
    status: singleRestaurantMode ? 'pass' : 'fail',
    hardConstraint: true,
    summary: singleRestaurantMode && primaryRestaurant
      ? `All items from ${primaryRestaurant.name} (${primaryRestaurant.id})`
      : `Cart mixes ${uniqueRestaurants.size} restaurants — single-restaurant order required`,
  });

  // 2. Price snapshot integrity check (if snapshot provided)
  const snapshotDrifts = validItems.filter(
    (line) =>
      line.unitPriceSnapshot !== undefined &&
      Number(line.unitPriceSnapshot) !== Number(line.dish.price)
  );
  if (snapshotDrifts.length > 0) {
    checks.push({
      id: 'cart:price_snapshot',
      category: 'metadata_integrity',
      label: 'Menu Price Parity',
      status: 'warn',
      hardConstraint: false,
      summary: `${snapshotDrifts.length} item(s) refreshed to latest menu price`,
    });
  }

  // 3. City match across all items
  const wrongCityItems = perItemPassports.filter((p) => p.restaurantCity !== input.profile.city);
  checks.push({
    id: 'cart:city_match',
    category: 'city_match',
    label: 'City Match',
    status: wrongCityItems.length === 0 ? 'pass' : 'fail',
    hardConstraint: true,
    summary:
      wrongCityItems.length === 0
        ? `All items deliver within ${input.profile.city}`
        : `${wrongCityItems.length} item(s) outside ${input.profile.city}`,
  });

  // 4. Restaurant availability
  const closedItems = perItemPassports.filter((p) => !p.restaurantIsOpen);
  checks.push({
    id: 'cart:restaurant_availability',
    category: 'restaurant_availability',
    label: 'Restaurant Availability',
    status: closedItems.length === 0 ? 'pass' : 'fail',
    hardConstraint: true,
    summary:
      closedItems.length === 0
        ? 'Restaurant is currently open'
        : 'Restaurant is closed; checkout blocked',
  });

  // 5. Dietary & Jain compatibility across all items
  const dietFailedItems = perItemPassports.filter((p) =>
    p.failedChecks.some((c) => c.category === 'dietary_compatibility')
  );
  checks.push({
    id: 'cart:dietary_compatibility',
    category: 'dietary_compatibility',
    label: 'Dietary Compatibility',
    status: dietFailedItems.length === 0 ? 'pass' : 'fail',
    hardConstraint: true,
    summary:
      dietFailedItems.length === 0
        ? `All ${perItemPassports.length} cart line(s) match '${input.profile.diet}' diet`
        : `${dietFailedItems.length} item(s) violate '${input.profile.diet}' diet (${dietFailedItems.map((p) => p.dishName).join(', ')})`,
  });

  if (input.profile.diet === 'jain') {
    const jainFailedItems = perItemPassports.filter(
      (p) => !(p.vegType === 'veg' && p.jainFriendly)
    );
    checks.push({
      id: 'cart:jain_compatibility',
      category: 'jain_compatibility',
      label: 'Jain Compatibility',
      status: jainFailedItems.length === 0 ? 'pass' : 'fail',
      hardConstraint: true,
      summary:
        jainFailedItems.length === 0
          ? 'All cart items are verified Jain-friendly'
          : `${jainFailedItems.length} item(s) are not Jain-friendly (${jainFailedItems.map((p) => p.dishName).join(', ')})`,
    });
  }

  // 6. Allergen evaluation aggregate across all items
  const allergenFailedItems = perItemPassports.filter(
    (p) => p.allergenEvaluation.status === 'fail'
  );
  const allergenUnknownItems = perItemPassports.filter(
    (p) => p.allergenEvaluation.status === 'unknown'
  );
  const allergenWarnItems = perItemPassports.filter(
    (p) => p.allergenEvaluation.status === 'warn'
  );

  let cartAllergenStatus: SafetyCheckStatus = 'pass';
  let cartAllergenSummary = ALLERGEN_CLEAR_HEADLINE;
  if (allergenFailedItems.length > 0) {
    cartAllergenStatus = 'fail';
    cartAllergenSummary = `Blocked: ${allergenFailedItems
      .map((p) => `${p.dishName} (${p.allergenEvaluation.matchedAllergens.join(', ')})`)
      .join('; ')}`;
  } else if (allergenUnknownItems.length > 0) {
    cartAllergenStatus = 'unknown';
    cartAllergenSummary =
      allergenUnknownItems[0]?.allergenEvaluation.headline ??
      'Unverified allergen metadata in cart';
  } else if (allergenWarnItems.length > 0) {
    cartAllergenStatus = 'warn';
    cartAllergenSummary =
      allergenWarnItems[0]?.allergenEvaluation.headline ??
      'Potential unlisted allergen suggested by dish name';
  }

  checks.push({
    id: 'cart:allergen_check',
    category: 'allergen_check',
    label: 'Cart Allergen Check',
    status: cartAllergenStatus,
    hardConstraint: true,
    summary: cartAllergenSummary,
  });

  // 7. Budget comparison (exact zero hidden fees)
  if (budgetLimitRupees !== null && budgetDeltaRupees !== null) {
    const withinBudget = budgetDeltaRupees <= 0;
    checks.push({
      id: 'cart:budget_comparison',
      category: 'budget_comparison',
      label: 'Cart Budget Check',
      status: withinBudget ? 'pass' : 'warn',
      hardConstraint: false,
      summary: withinBudget
        ? `Cart total ₹${totalRupees} ≤ ₹${budgetLimitRupees} budget (₹0 delivery fee)`
        : `Cart total ₹${totalRupees} exceeds ₹${budgetLimitRupees} budget by +₹${budgetDeltaRupees}`,
      expected: `≤ ₹${budgetLimitRupees}`,
      actual: `₹${totalRupees}`,
    });
  }

  // 8. ETA comparison
  if (targetEtaMinutes !== null && etaDeltaMinutes !== null) {
    const onTime = etaDeltaMinutes <= 0;
    checks.push({
      id: 'cart:eta_comparison',
      category: 'eta_comparison',
      label: 'Cart Delivery ETA',
      status: onTime ? 'pass' : 'warn',
      hardConstraint: false,
      summary: onTime
        ? `Estimated delivery ${maxItemEtaMinutes} min ≤ ${targetEtaMinutes} min target`
        : `Estimated delivery ${maxItemEtaMinutes} min exceeds ${targetEtaMinutes} min target (+${etaDeltaMinutes} min)`,
      expected: `≤ ${targetEtaMinutes} min`,
      actual: `${maxItemEtaMinutes} min`,
    });
  }

  // 9. High-value second-confirm threshold (> ₹2,000)
  checks.push({
    id: 'cart:high_value_threshold',
    category: 'high_value_threshold',
    label: 'High-Value Order Guard',
    status: requiresSecondConfirm ? 'warn' : 'pass',
    hardConstraint: false,
    summary: requiresSecondConfirm
      ? `Order total ₹${totalRupees} exceeds ₹${HIGH_VALUE_THRESHOLD_RUPEES} — second confirmation required`
      : `Order total ₹${totalRupees} ≤ ₹${HIGH_VALUE_THRESHOLD_RUPEES} standard confirmation threshold`,
    expected: `≤ ₹${HIGH_VALUE_THRESHOLD_RUPEES}`,
    actual: `₹${totalRupees}`,
  });

  // 10. Staleness evaluation against expected confirmation/preview snapshot
  const passportSignature = computePassportSignature(
    scope,
    cartVersion,
    cartHash,
    preferencesHash
  );

  const syntheticPassportForStaleCheck: Pick<CartSafetyPassport, 'scope' | 'staleness'> = {
    scope,
    staleness: {
      cartVersion: input.expectedCartVersion ?? cartVersion,
      cartHash: input.expectedCartHash ?? cartHash,
      preferencesHash: input.expectedPreferencesHash ?? preferencesHash,
      passportSignature,
      passportGeneratedAt,
      isStale: false,
      staleReasons: [],
    },
  };

  const stalenessEval = evaluatePassportStaleness({
    passport: syntheticPassportForStaleCheck,
    currentCartVersion: cartVersion,
    currentCartHash: cartHash,
    currentPreferencesHash: preferencesHash,
    now,
  });

  if (stalenessEval.isStale) {
    checks.push({
      id: 'cart:staleness_guard',
      category: 'metadata_integrity',
      label: 'Passport Freshness',
      status: 'fail',
      hardConstraint: true,
      summary: `Safety Passport is stale: ${stalenessEval.staleReasons.join('; ')}`,
    });
  }

  const { passedChecks, failedChecks, warningChecks, overallStatus, hasHardBlocker } =
    summarizeCheckGroups(checks);

  const limitationsSet = new Set<string>();
  for (const itemPassport of perItemPassports) {
    for (const lim of itemPassport.dataLimitations) {
      limitationsSet.add(lim);
    }
  }

  const staleness: PassportStalenessMetadata = {
    cartVersion,
    cartHash,
    preferencesHash,
    passportSignature,
    passportGeneratedAt,
    isStale: stalenessEval.isStale,
    staleReasons: stalenessEval.staleReasons,
  };

  const isCheckoutAllowed =
    !stalenessEval.isStale &&
    singleRestaurantMode &&
    !hasHardBlocker &&
    perItemPassports.every((p) => p.isOrderable);

  return {
    passportId: `CSP-v${cartVersion}-${passportSignature.slice(0, 6)}`,
    scope,
    overallStatus,
    isCheckoutAllowed,
    requiresSecondConfirm,
    cartId: input.cartId ?? null,
    restaurantId: primaryRestaurant?.id ?? null,
    restaurantName: primaryRestaurant?.name ?? null,
    itemCount: perItemPassports.length,
    totalQuantity,
    totalRupees,
    budgetLimitRupees,
    budgetDeltaRupees,
    maxItemEtaMinutes,
    targetEtaMinutes,
    etaDeltaMinutes,
    perItemPassports,
    checks,
    passedChecks,
    failedChecks,
    warningChecks,
    dataLimitations: [...limitationsSet],
    crossContaminationNotice: CROSS_CONTAMINATION_NOTICE,
    staleness,
  };
}
