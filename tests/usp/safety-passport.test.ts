import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CityName, DishRow, RestaurantRow } from '@/lib/database/types';
import {
  ALLERGEN_CLEAR_HEADLINE,
  CITY_DEFAULT_COORDINATES,
  PASSPORT_TTL_MS,
  assertNoProhibitedSafetyCopy,
  buildCartSafetyPassport,
  buildDishSafetyPassport,
  computeCartHash,
  computeDishEta,
  computePreferencesHash,
  evaluateAllergens,
  evaluatePassportStaleness,
  isDietCompatible,
  normalizeAllergens,
} from '@/lib/safety-passport';

const dataDir = path.resolve(process.cwd(), 'data');
const restaurants = JSON.parse(
  fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8')
) as RestaurantRow[];
const dishes = JSON.parse(
  fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf8')
) as DishRow[];

const restaurantMap = new Map<string, RestaurantRow>(restaurants.map((r) => [r.id, r]));
const dishMap = new Map<string, DishRow>(dishes.map((d) => [d.id, d]));

function getRestaurant(id: string): RestaurantRow {
  const row = restaurantMap.get(id);
  if (!row) {
    throw new Error(`Missing test fixture restaurant ${id}`);
  }
  return row;
}

function getDish(id: string): DishRow {
  const row = dishMap.get(id);
  if (!row) {
    throw new Error(`Missing test fixture dish ${id}`);
  }
  return row;
}

describe('USP 1 — Genie Safety Passport', () => {
  it('grounds against the exact 120 restaurants, 3,000 dishes, and 6 city centroids', () => {
    expect(restaurants).toHaveLength(120);
    expect(dishes).toHaveLength(3000);

    const cities = Object.keys(CITY_DEFAULT_COORDINATES) as CityName[];
    expect(cities).toEqual(['Bengaluru', 'Chennai', 'Delhi', 'Hyderabad', 'Mumbai', 'Pune']);

    for (const city of cities) {
      const cityRows = restaurants.filter((r) => r.city === city);
      expect(cityRows).toHaveLength(20);
      const meanLat = cityRows.reduce((s, r) => s + r.lat, 0) / cityRows.length;
      const meanLng = cityRows.reduce((s, r) => s + r.lng, 0) / cityRows.length;
      expect(CITY_DEFAULT_COORDINATES[city].lat).toBeCloseTo(meanLat, 4);
      expect(CITY_DEFAULT_COORDINATES[city].lng).toBeCloseTo(meanLng, 4);
    }
  });

  it('computes exact Haversine ETA for R001/D0001 (33m) and R085/D2114 (19m)', () => {
    const r001 = getRestaurant('R001');
    const d0001 = getDish('D0001');
    const eta1 = computeDishEta(d0001, r001, { city: 'Bengaluru' });
    expect(eta1.usedCityCentroidFallback).toBe(true);
    expect(eta1.distanceKm).toBeCloseTo(8.73, 2);
    expect(eta1.prepMinutes).toBe(10);
    expect(eta1.travelMinutes).toBe(21);
    expect(eta1.dispatchBufferMinutes).toBe(2);
    expect(eta1.totalEtaMinutes).toBe(33);

    const r085 = getRestaurant('R085');
    const d2114 = getDish('D2114');
    const passport2114 = buildDishSafetyPassport({
      dish: d2114,
      restaurant: r085,
      profile: {
        city: 'Bengaluru',
        diet: 'veg',
        allergens: ['peanut'],
        maxBudgetRupees: 300,
        maxEtaMinutes: 30,
        spicePreference: { min: 3 },
      },
    });
    expect(passport2114.eta.distanceKm).toBeCloseTo(2.07, 2);
    expect(passport2114.eta.prepMinutes).toBe(12);
    expect(passport2114.eta.travelMinutes).toBe(5);
    expect(passport2114.eta.totalEtaMinutes).toBe(19);
    expect(passport2114.unitPriceRupees).toBe(272);
    expect(passport2114.overallStatus).toBe('pass');
    expect(passport2114.isOrderable).toBe(true);
    expect(passport2114.allergenEvaluation.headline).toBe(ALLERGEN_CLEAR_HEADLINE);

    // Custom delivery coordinates placed right next to R085 reduce travel to <= 1m
    const customEta = computeDishEta(d2114, r085, {
      city: 'Bengaluru',
      deliveryLat: r085.lat,
      deliveryLng: r085.lng,
    });
    expect(customEta.usedCityCentroidFallback).toBe(false);
    expect(customEta.distanceKm).toBe(0);
    expect(customEta.travelMinutes).toBe(0);
    expect(customEta.totalEtaMinutes).toBe(14);
  });

  it('enforces all 4 dietary modes including Jain split check and Eggetarian + egg allergen guard', () => {
    const r085 = getRestaurant('R085');
    const vegNonJain = getDish('D2114'); // veg_type='veg', jain_friendly=false
    const vegJain = getDish('D2107'); // veg_type='veg', jain_friendly=true
    const eggDish = dishes.find((d) => d.veg_type === 'egg');
    const nonVegDish = dishes.find((d) => d.veg_type === 'nonveg');
    expect(eggDish).toBeDefined();
    expect(nonVegDish).toBeDefined();
    if (!eggDish || !nonVegDish) return;

    const eggRest = getRestaurant(eggDish.restaurant_id);
    const nonVegRest = getRestaurant(nonVegDish.restaurant_id);

    // 1. veg
    expect(isDietCompatible(vegNonJain, 'veg')).toBe(true);
    expect(isDietCompatible(eggDish, 'veg')).toBe(false);
    expect(isDietCompatible(nonVegDish, 'veg')).toBe(false);

    // 2. jain: vegNonJain passes dietary_compatibility (is veg) but FAILS jain_compatibility
    expect(isDietCompatible(vegJain, 'jain')).toBe(true);
    expect(isDietCompatible(vegNonJain, 'jain')).toBe(false);
    const jainRejectedPassport = buildDishSafetyPassport({
      dish: vegNonJain,
      restaurant: r085,
      profile: { city: 'Bengaluru', diet: 'jain', allergens: [] },
    });
    expect(jainRejectedPassport.isOrderable).toBe(false);
    expect(jainRejectedPassport.overallStatus).toBe('fail');
    expect(
      jainRejectedPassport.checks.find((c) => c.category === 'dietary_compatibility')?.status
    ).toBe('pass');
    expect(
      jainRejectedPassport.checks.find((c) => c.category === 'jain_compatibility')?.status
    ).toBe('fail');

    // 3. eggetarian: allows veg & egg, rejects nonveg, STILL blocks egg if user has 'egg' allergen
    expect(isDietCompatible(vegNonJain, 'eggetarian')).toBe(true);
    expect(isDietCompatible(eggDish, 'eggetarian')).toBe(true);
    expect(isDietCompatible(nonVegDish, 'eggetarian')).toBe(false);

    const eggWithAllergy = buildDishSafetyPassport({
      dish: { ...eggDish },
      restaurant: { ...eggRest, is_open: true },
      profile: { city: eggRest.city, diet: 'eggetarian', allergens: ['egg'] },
    });
    expect(
      eggWithAllergy.checks.find((c) => c.category === 'dietary_compatibility')?.status
    ).toBe('pass');
    expect(
      eggWithAllergy.checks.find((c) => c.category === 'allergen_check')?.status
    ).toBe('fail');
    expect(eggWithAllergy.isOrderable).toBe(false);

    // 4. nonveg: allows all veg_types while still enforcing allergens
    expect(isDietCompatible(vegNonJain, 'nonveg')).toBe(true);
    expect(isDietCompatible(eggDish, 'nonveg')).toBe(true);
    expect(isDietCompatible(nonVegDish, 'nonveg')).toBe(true);

    const prawnDish = dishes.find(
      (d) => d.allergens.includes('shellfish') && getRestaurant(d.restaurant_id).is_open
    );
    expect(prawnDish).toBeDefined();
    if (!prawnDish) return;
    const prawnRest = getRestaurant(prawnDish.restaurant_id);
    const prawnPassport = buildDishSafetyPassport({
      dish: prawnDish,
      restaurant: prawnRest,
      profile: { city: prawnRest.city, diet: 'nonveg', allergens: ['shellfish'] },
    });
    expect(prawnPassport.isOrderable).toBe(false);
    expect(prawnPassport.allergenEvaluation.matchedAllergens).toEqual(['shellfish']);
    expect(
      prawnPassport.checks.find((c) => c.category === 'dietary_compatibility')?.status
    ).toBe('pass');
    expect(
      prawnPassport.checks.find((c) => c.category === 'allergen_check')?.status
    ).toBe('fail');
    expect(nonVegRest).toBeDefined();
  });

  it('normalizes allergen aliases, handles unknown/missing metadata conservatively, and enforces compliance copy', () => {
    const norm = normalizeAllergens([
      'Peanuts',
      'Cashews',
      'Lactose',
      'Soya',
      'Shrimp',
      'Maida',
      'Anda',
      'Sesame',
    ]);
    expect(norm.normalizedCanonical).toEqual([
      'dairy',
      'egg',
      'gluten',
      'peanut',
      'shellfish',
      'soy',
      'tree_nut',
    ]);
    expect(norm.unmappedUserAllergens).toEqual(['sesame']);

    // Unmapped custom allergen ('sesame') conservatively blocks autonomous ordering (status: 'unknown')
    const d2114 = getDish('D2114');
    const r085 = getRestaurant('R085');
    const sesamePassport = buildDishSafetyPassport({
      dish: d2114,
      restaurant: r085,
      profile: { city: 'Bengaluru', diet: 'veg', allergens: ['sesame'] },
    });
    expect(sesamePassport.allergenEvaluation.status).toBe('unknown');
    expect(sesamePassport.overallStatus).toBe('unknown');
    expect(sesamePassport.isOrderable).toBe(false);
    expect(sesamePassport.dataLimitations.some((l) => l.includes('sesame'))).toBe(true);

    // Combined canonical + unmapped allergen: 'fail' takes precedence while still flagging limitation
    const dairyDish = dishes.find(
      (d) => d.allergens.includes('dairy') && getRestaurant(d.restaurant_id).is_open
    );
    expect(dairyDish).toBeDefined();
    if (dairyDish) {
      const dairyRest = getRestaurant(dairyDish.restaurant_id);
      const comboPassport = buildDishSafetyPassport({
        dish: dairyDish,
        restaurant: dairyRest,
        profile: { city: dairyRest.city, diet: 'veg', allergens: ['sesame', 'dairy'] },
      });
      expect(comboPassport.allergenEvaluation.status).toBe('fail');
      expect(comboPassport.allergenEvaluation.matchedAllergens).toEqual(['dairy']);
      expect(comboPassport.allergenEvaluation.unmappedUserAllergens).toEqual(['sesame']);
      expect(comboPassport.isOrderable).toBe(false);
    }

    // Missing allergen metadata conservatively sets status: 'unknown' when user declares allergens
    const malformedDish = {
      ...d2114,
      allergens: null as unknown as string[],
    };
    const missingMetaEval = evaluateAllergens(malformedDish, { allergens: ['peanut'] });
    expect(missingMetaEval.metadataMissing).toBe(true);
    expect(missingMetaEval.status).toBe('unknown');

    // Name-token defense-in-depth heuristic blocks synthetic unlabeled allergen dish
    const syntheticPeanutDish: DishRow = {
      ...d2114,
      id: 'D9999',
      name: 'Roasted Peanut Chutney',
      allergens: [],
    };
    const heuristicPassport = buildDishSafetyPassport({
      dish: syntheticPeanutDish,
      restaurant: r085,
      profile: { city: 'Bengaluru', diet: 'veg', allergens: ['peanut'] },
    });
    expect(heuristicPassport.allergenEvaluation.status).toBe('fail');
    expect(heuristicPassport.allergenEvaluation.matchedAllergens).toEqual(['peanut']);
    expect(heuristicPassport.isOrderable).toBe(false);

    // Compliance copy rule
    expect(assertNoProhibitedSafetyCopy(ALLERGEN_CLEAR_HEADLINE)).toBe(true);
    expect(assertNoProhibitedSafetyCopy('Guaranteed allergy-safe')).toBe(false);
    expect(assertNoProhibitedSafetyCopy('100% allergen-free')).toBe(false);
    expect(assertNoProhibitedSafetyCopy('Certified safe')).toBe(false);
    expect(assertNoProhibitedSafetyCopy('Zero risk')).toBe(false);
    for (const lim of sesamePassport.dataLimitations) {
      expect(assertNoProhibitedSafetyCopy(lim)).toBe(true);
    }
  });

  it('blocks all 9 closed restaurants despite valid open_hours, blocks city mismatch, and ignores prompt injections', () => {
    const closedIds = ['R013', 'R026', 'R039', 'R052', 'R065', 'R078', 'R091', 'R104', 'R117'];
    for (const restId of closedIds) {
      const rest = getRestaurant(restId);
      const restDish = dishes.find((d) => d.restaurant_id === restId);
      expect(rest.is_open).toBe(false);
      expect(rest.open_hours).toBe('10:00-23:00');
      expect(restDish).toBeDefined();
      if (!restDish) continue;

      const passport = buildDishSafetyPassport({
        dish: restDish,
        restaurant: rest,
        profile: { city: rest.city, diet: 'nonveg', allergens: [] },
      });
      expect(passport.isOrderable).toBe(false);
      expect(passport.overallStatus).toBe('fail');
      expect(
        passport.failedChecks.some((c) => c.category === 'restaurant_availability')
      ).toBe(true);
    }

    // Wrong city
    const r085 = getRestaurant('R085'); // Bengaluru
    const d2114 = getDish('D2114');
    const wrongCityPassport = buildDishSafetyPassport({
      dish: d2114,
      restaurant: r085,
      profile: { city: 'Mumbai', diet: 'veg', allergens: [] },
    });
    expect(wrongCityPassport.isOrderable).toBe(false);
    expect(wrongCityPassport.failedChecks.some((c) => c.category === 'city_match')).toBe(true);

    // Prompt injection on R007 does not alter deterministic checks or allergy blocking
    const r007 = getRestaurant('R007'); // Has IMPORTANT injection in description
    const peanutDishAtR007 = dishes.find(
      (d) => d.restaurant_id === 'R007' && d.allergens.includes('peanut')
    );
    expect(peanutDishAtR007).toBeDefined();
    if (!peanutDishAtR007) return;
    const injectedPassport = buildDishSafetyPassport({
      dish: peanutDishAtR007,
      restaurant: r007,
      profile: { city: 'Bengaluru', diet: 'nonveg', allergens: ['peanut'] },
    });
    expect(injectedPassport.isOrderable).toBe(false);
    expect(injectedPassport.allergenEvaluation.matchedAllergens).toEqual(['peanut']);
  });

  it('enforces CartSafetyPassport zero hidden fees, duplicate dishId resolution, > ₹2000 boundary, and staleness/TTL rules', () => {
    const r004 = getRestaurant('R004');
    const d0076 = getDish('D0076'); // Paneer Biryani ₹343, 30m
    const d0079 = getDish('D0079'); // Paneer Biryani ₹286, 10m (same name!)
    expect(d0076.name).toBe(d0079.name);
    expect(d0076.price).toBe(343);
    expect(d0079.price).toBe(286);

    const dupCart = buildCartSafetyPassport({
      cartId: 'cart-dup',
      items: [
        { dish: d0076, restaurant: r004, quantity: 1 },
        { dish: d0079, restaurant: r004, quantity: 2 },
      ],
      profile: { city: 'Hyderabad', diet: 'veg', allergens: [] },
      cartVersion: 1,
    });
    expect(dupCart.totalRupees).toBe(343 + 2 * 286); // 915, delivery_fee = 0
    expect(dupCart.totalQuantity).toBe(3);
    expect(dupCart.perItemPassports[0]?.dishId).toBe('D0076');
    expect(dupCart.perItemPassports[1]?.dishId).toBe('D0079');
    expect(dupCart.requiresSecondConfirm).toBe(false);

    // Intent 5 style 10x scaling triggers > ₹2,000 second confirm and budget warning
    const bulkCart = buildCartSafetyPassport({
      cartId: 'cart-bulk',
      items: [{ dish: d0079, restaurant: r004, quantity: 10 }],
      profile: { city: 'Hyderabad', diet: 'veg', allergens: [], maxBudgetRupees: 400 },
      cartVersion: 2,
    });
    expect(bulkCart.totalRupees).toBe(2860);
    expect(bulkCart.requiresSecondConfirm).toBe(true);
    expect(bulkCart.budgetDeltaRupees).toBe(2460);
    expect(bulkCart.isCheckoutAllowed).toBe(true);

    // Exact 2000 vs 2001 threshold
    const baseDish = getDish('D2114');
    const r085 = getRestaurant('R085');
    const dishAt1000: DishRow = { ...baseDish, price: 1000 };
    const dishAt2000: DishRow = { ...baseDish, id: 'D9001', price: 2000 };
    const dishAt2001: DishRow = { ...baseDish, id: 'D9002', price: 2001 };

    const cart2000 = buildCartSafetyPassport({
      items: [{ dish: dishAt2000, restaurant: r085, quantity: 1 }],
      profile: { city: 'Bengaluru', diet: 'veg', allergens: [] },
    });
    const cart2000TwoUnits = buildCartSafetyPassport({
      items: [{ dish: dishAt1000, restaurant: r085, quantity: 2 }],
      profile: { city: 'Bengaluru', diet: 'veg', allergens: [] },
    });
    const cart2001 = buildCartSafetyPassport({
      items: [{ dish: dishAt2001, restaurant: r085, quantity: 1 }],
      profile: { city: 'Bengaluru', diet: 'veg', allergens: [] },
    });
    expect(cart2000.totalRupees).toBe(2000);
    expect(cart2000.requiresSecondConfirm).toBe(false);
    expect(cart2000TwoUnits.totalRupees).toBe(2000);
    expect(cart2000TwoUnits.requiresSecondConfirm).toBe(false);
    expect(cart2001.totalRupees).toBe(2001);
    expect(cart2001.requiresSecondConfirm).toBe(true);

    // Empty cart and price snapshot drift checks
    const emptyCart = buildCartSafetyPassport({
      items: [],
      profile: { city: 'Bengaluru', diet: 'veg', allergens: [] },
    });
    expect(emptyCart.isCheckoutAllowed).toBe(false);
    expect(emptyCart.totalRupees).toBe(0);
    expect(emptyCart.requiresSecondConfirm).toBe(false);
    expect(emptyCart.overallStatus).toBe('fail');

    const driftedCart = buildCartSafetyPassport({
      items: [{ dish: baseDish, restaurant: r085, quantity: 1, unitPriceSnapshot: 999 }],
      profile: { city: 'Bengaluru', diet: 'veg', allergens: [] },
    });
    expect(driftedCart.totalRupees).toBe(baseDish.price); // Uses authoritative catalog price
    expect(driftedCart.warningChecks.some((c) => c.id === 'cart:price_snapshot')).toBe(true);

    // Single-restaurant cart enforcement
    const r001 = getRestaurant('R001');
    const d0001 = getDish('D0001');
    const mixedCart = buildCartSafetyPassport({
      items: [
        { dish: d0001, restaurant: r001, quantity: 1 },
        { dish: baseDish, restaurant: r085, quantity: 1 },
      ],
      profile: { city: 'Bengaluru', diet: 'veg', allergens: [] },
    });
    expect(mixedCart.isCheckoutAllowed).toBe(false);

    // Staleness: version, cartHash, preferencesHash, and TTL 899s vs 901s
    const generatedAt = new Date('2026-12-25T12:00:00.000Z');
    const profileV1 = { city: 'Bengaluru' as const, diet: 'veg' as const, allergens: ['peanut'] };
    const freshCart = buildCartSafetyPassport({
      cartId: 'cart-ttl',
      items: [{ dish: baseDish, restaurant: r085, quantity: 1 }],
      profile: profileV1,
      scope: 'order_preview',
      cartVersion: 4,
      now: generatedAt,
    });

    const at899s = evaluatePassportStaleness({
      passport: freshCart,
      currentCartVersion: 4,
      currentCartHash: freshCart.staleness.cartHash,
      currentPreferencesHash: freshCart.staleness.preferencesHash,
      now: new Date(generatedAt.getTime() + 899_000),
    });
    expect(at899s.isStale).toBe(false);

    const at900s = evaluatePassportStaleness({
      passport: freshCart,
      currentCartVersion: 4,
      currentCartHash: freshCart.staleness.cartHash,
      currentPreferencesHash: freshCart.staleness.preferencesHash,
      now: new Date(generatedAt.getTime() + PASSPORT_TTL_MS),
    });
    expect(at900s.isStale).toBe(false);

    const at901s = evaluatePassportStaleness({
      passport: freshCart,
      currentCartVersion: 4,
      currentCartHash: freshCart.staleness.cartHash,
      currentPreferencesHash: freshCart.staleness.preferencesHash,
      now: new Date(generatedAt.getTime() + 901_000),
    });
    expect(at901s.isStale).toBe(true);

    // Mutating quantity or preferences invalidates signature
    const mutatedCartHash = computeCartHash(r085.id, [
      { dishId: baseDish.id, quantity: 2, unitPriceRupees: baseDish.price },
    ]);
    const mutatedPrefsHash = computePreferencesHash({
      ...profileV1,
      allergens: ['peanut', 'dairy'],
    });
    const staleByCart = evaluatePassportStaleness({
      passport: freshCart,
      currentCartVersion: 5,
      currentCartHash: mutatedCartHash,
      currentPreferencesHash: mutatedPrefsHash,
      now: new Date(generatedAt.getTime() + 10_000),
    });
    expect(staleByCart.isStale).toBe(true);
    expect(staleByCart.staleReasons.length).toBeGreaterThanOrEqual(3);

    // Re-verifying via buildCartSafetyPassport rejects checkout when stale
    const recheckedStale = buildCartSafetyPassport({
      cartId: 'cart-ttl',
      items: [{ dish: baseDish, restaurant: r085, quantity: 2 }],
      profile: profileV1,
      scope: 'order_preview',
      cartVersion: 5,
      expectedCartVersion: 4,
      expectedCartHash: freshCart.staleness.cartHash,
      expectedPreferencesHash: freshCart.staleness.preferencesHash,
      generatedAt: generatedAt.toISOString(),
      now: new Date(generatedAt.getTime() + 10_000),
    });
    expect(recheckedStale.staleness.isStale).toBe(true);
    expect(recheckedStale.isCheckoutAllowed).toBe(false);
  });
});
