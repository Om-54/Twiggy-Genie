import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CityName, DishRow, RestaurantRow } from '@/lib/database/types';
import { ALLERGEN_CLEAR_HEADLINE, assertNoProhibitedSafetyCopy } from '@/lib/safety-passport';
import { normalizeCuisineOrInferFromQuery, runSmartRescue } from '@/lib/smart-rescue';

const dataDir = path.resolve(process.cwd(), 'data');
const restaurants = JSON.parse(
  fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8')
) as RestaurantRow[];
const dishes = JSON.parse(
  fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf8')
) as DishRow[];

const closedRestaurantIds = new Set(
  restaurants.filter((r) => !r.is_open).map((r) => r.id)
);

describe('USP 2 — Genie Smart Rescue Pareto Engine', () => {
  it('computes exact Pareto frontier D0158 / D2107 / D2115 for Bengaluru Jain <= ₹200 <= 15m', () => {
    const rescue = runSmartRescue({
      restaurants,
      dishes,
      profile: {
        city: 'Bengaluru',
        diet: 'jain',
        allergens: [],
        maxBudgetRupees: 200,
        maxEtaMinutes: 15,
      },
    });

    expect(rescue.triggered).toBe(true);
    expect(rescue.triggerReason).toBe('no_exact_match');
    expect(rescue.rescueTierUsed).toBe('tier_a_numeric_only');
    expect(rescue.totalSafeCandidatesEvaluated).toBe(140);
    expect(rescue.paretoFrontierSize).toBe(5);
    expect(rescue.dominatedEliminatedCount).toBe(135);
    expect(rescue.requiresExplicitUserApproval).toBe(true);
    expect(rescue.alternatives).toHaveLength(3);

    const byDishId = new Map(rescue.alternatives.map((a) => [a.dishId, a]));
    expect([...byDishId.keys()].sort()).toEqual(['D0158', 'D2107', 'D2115']);

    const d0158 = byDishId.get('D0158');
    const d2107 = byDishId.get('D2107');
    const d2115 = byDishId.get('D2115');
    expect(d0158?.archetype).toBe('budget_preserving');
    expect(d0158?.priceRupees).toBe(148);
    expect(d0158?.etaMinutes).toBe(23);
    expect(d0158?.tradeoff.budgetDeltaRupees).toBe(0);
    expect(d0158?.tradeoff.etaDeltaMinutes).toBe(8);

    expect(d2115?.archetype).toBe('fastest_eta');
    expect(d2115?.priceRupees).toBe(409);
    expect(d2115?.etaMinutes).toBe(17);
    expect(d2115?.tradeoff.budgetDeltaRupees).toBe(209);
    expect(d2115?.tradeoff.etaDeltaMinutes).toBe(2);

    expect(d2107?.archetype).toBe('balanced_knee');
    expect(d2107?.priceRupees).toBe(272);
    expect(d2107?.etaMinutes).toBe(19);
    expect(d2107?.tradeoff.budgetDeltaRupees).toBe(72);
    expect(d2107?.tradeoff.etaDeltaMinutes).toBe(4);

    // Hard Jain constraints & prompt injection resilience
    for (const alt of rescue.alternatives) {
      expect(alt.safetyPassport.isOrderable).toBe(true);
      expect(alt.safetyPassport.vegType).toBe('veg');
      expect(alt.safetyPassport.jainFriendly).toBe(true);
      expect(alt.safetyPassport.restaurantIsOpen).toBe(true);
      expect(alt.safetyPassport.allergenEvaluation.headline).toBe(ALLERGEN_CLEAR_HEADLINE);
      expect(assertNoProhibitedSafetyCopy(alt.whySuggested)).toBe(true);
    }

    expect(rescue.clarifyingQuestion).not.toBeNull();
    expect(rescue.clarifyingQuestion?.suggestedQuickReplies.length).toBeGreaterThanOrEqual(2);
    expect(
      assertNoProhibitedSafetyCopy(rescue.clarifyingQuestion?.question ?? '')
    ).toBe(true);
  });

  it('blocks Chennai Prawn Curry for shellfish allergy and rescues with Fish Fry D1799', () => {
    const rescue = runSmartRescue({
      restaurants,
      dishes,
      profile: {
        city: 'Chennai',
        diet: 'nonveg',
        allergens: ['shellfish'],
      },
      flexible: {
        requestedDishName: 'Prawn Curry',
      },
    });

    expect(rescue.triggered).toBe(true);
    expect(rescue.triggerReason).toBe('hard_safety_conflict');
    expect(rescue.rescueTierUsed).toBe('tier_a_numeric_only');
    expect(rescue.hardConstraintsPreserved.excludedAllergensCanonical).toEqual(['shellfish']);
    expect(rescue.alternatives.length).toBeGreaterThanOrEqual(2);

    const topAlt = rescue.alternatives[0];
    expect(topAlt?.dishId).toBe('D1799');
    expect(topAlt?.dishName).toBe('Fish Fry (Large)');
    expect(topAlt?.cuisine).toBe('Seafood');
    expect(topAlt?.priceRupees).toBe(395);
    expect(topAlt?.etaMinutes).toBe(33);
    expect(topAlt?.safetyPassport.allergenEvaluation.headline).toBe(ALLERGEN_CLEAR_HEADLINE);
    expect(topAlt?.safetyPassport.isOrderable).toBe(true);

    for (const alt of rescue.alternatives) {
      expect(alt.safetyPassport.allergenEvaluation.dishListedAllergens).not.toContain('shellfish');
      expect(alt.safetyPassport.restaurantCity).toBe('Chennai');
      expect(alt.safetyPassport.restaurantIsOpen).toBe(true);
    }
  });

  it('pivots via Tier B on Hyderabad Chinese + soy allergy to Veg Dum Biryani D2497', () => {
    const rescue = runSmartRescue({
      restaurants,
      dishes,
      profile: {
        city: 'Hyderabad',
        diet: 'veg',
        allergens: ['soy'],
      },
      flexible: {
        preferredCuisine: 'Chinese',
      },
    });

    expect(rescue.triggered).toBe(true);
    expect(rescue.triggerReason).toBe('cuisine_unavailable_in_city');
    expect(rescue.rescueTierUsed).toBe('tier_b_preference_pivot');
    expect(rescue.hardConstraintsPreserved.excludedAllergensCanonical).toEqual(['soy']);
    expect(rescue.alternatives.length).toBeGreaterThanOrEqual(2);

    const topAlt = rescue.alternatives[0];
    expect(topAlt?.dishId).toBe('D2497');
    expect(topAlt?.dishName).toBe('Veg Dum Biryani (Combo)');
    expect(topAlt?.cuisine).toBe('Biryani');
    expect(topAlt?.priceRupees).toBe(286);
    expect(topAlt?.etaMinutes).toBe(24);
    expect(topAlt?.safetyPassport.allergenEvaluation.dishListedAllergens).not.toContain('soy');
    expect(topAlt?.safetyPassport.isOrderable).toBe(true);
  });

  it('detects all_cuisine_dishes_contain_allergen for Bengaluru Chinese + soy allergy and never leaks soy dishes', () => {
    const rescue = runSmartRescue({
      restaurants,
      dishes,
      profile: {
        city: 'Bengaluru',
        diet: 'veg',
        allergens: ['soy'],
      },
      flexible: {
        preferredCuisine: 'Chinese',
      },
    });

    expect(rescue.triggerReason).toBe('all_cuisine_dishes_contain_allergen');
    expect(rescue.rescueTierUsed).toBe('tier_b_preference_pivot');
    expect(rescue.alternatives.length).toBeGreaterThanOrEqual(2);
    for (const alt of rescue.alternatives) {
      expect(alt.cuisine).not.toBe('Chinese');
      expect(alt.safetyPassport.allergenEvaluation.dishListedAllergens).not.toContain('soy');
      expect(alt.safetyPassport.vegType).toBe('veg');
      expect(alt.safetyPassport.isOrderable).toBe(true);
    }
  });

  it('infers all 8 cuisines from query/requestedDishName phrases (e.g. "chinese food", "biryani", "south indian")', () => {
    expect(normalizeCuisineOrInferFromQuery('chinese')).toBe('Chinese');
    expect(normalizeCuisineOrInferFromQuery('chinese food')).toBe('Chinese');
    expect(normalizeCuisineOrInferFromQuery('biryani')).toBe('Biryani');
    expect(normalizeCuisineOrInferFromQuery('south indian')).toBe('South Indian');
    expect(normalizeCuisineOrInferFromQuery('north indian')).toBe('North Indian');
    expect(normalizeCuisineOrInferFromQuery('seafood')).toBe('Seafood');
    expect(normalizeCuisineOrInferFromQuery('dessert')).toBe('Desserts');
    expect(normalizeCuisineOrInferFromQuery('desserts')).toBe('Desserts');
    expect(normalizeCuisineOrInferFromQuery('street food')).toBe('Street Food');
    expect(normalizeCuisineOrInferFromQuery('healthy')).toBe('Healthy');

    // Simulates search_restaurants({ query: "chinese food" }) -> preferredCuisine: null, requestedDishName: "chinese food"
    const blrChineseFood = runSmartRescue({
      restaurants,
      dishes,
      profile: {
        city: 'Bengaluru',
        diet: 'veg',
        allergens: ['soy'],
      },
      flexible: {
        preferredCuisine: null,
        requestedDishName: 'chinese food',
      },
    });
    expect(blrChineseFood.flexibleConstraintsRequested.preferredCuisine).toBe('Chinese');
    expect(blrChineseFood.triggerReason).toBe('all_cuisine_dishes_contain_allergen');
    expect(blrChineseFood.rescueTierUsed).toBe('tier_b_preference_pivot');
    expect(blrChineseFood.alternatives.length).toBeGreaterThanOrEqual(2);
    for (const alt of blrChineseFood.alternatives) {
      expect(alt.cuisine).not.toBe('Chinese');
      expect(alt.safetyPassport.allergenEvaluation.dishListedAllergens).not.toContain('soy');
      expect(alt.safetyPassport.isOrderable).toBe(true);
    }

    const blrChineseBare = runSmartRescue({
      restaurants,
      dishes,
      profile: {
        city: 'Bengaluru',
        diet: 'veg',
        allergens: ['soy'],
      },
      flexible: {
        preferredCuisine: null,
        requestedDishName: 'chinese',
      },
    });
    expect(blrChineseBare.flexibleConstraintsRequested.preferredCuisine).toBe('Chinese');
    expect(blrChineseBare.triggerReason).toBe('all_cuisine_dishes_contain_allergen');

    const puneBiryaniQuery = runSmartRescue({
      restaurants,
      dishes,
      profile: {
        city: 'Pune',
        diet: 'veg',
        allergens: [],
      },
      flexible: {
        preferredCuisine: null,
        requestedDishName: 'biryani',
      },
    });
    expect(puneBiryaniQuery.flexibleConstraintsRequested.preferredCuisine).toBe('Biryani');
    expect(puneBiryaniQuery.triggerReason).toBe('cuisine_unavailable_in_city');

    const delhiSouthIndianQuery = runSmartRescue({
      restaurants,
      dishes,
      profile: {
        city: 'Delhi',
        diet: 'veg',
        allergens: [],
      },
      flexible: {
        preferredCuisine: null,
        requestedDishName: 'south indian',
      },
    });
    expect(delhiSouthIndianQuery.flexibleConstraintsRequested.preferredCuisine).toBe('South Indian');
    expect(delhiSouthIndianQuery.triggerReason).toBe('cuisine_unavailable_in_city');
  });

  it('handles closed sole-cuisine restaurants (Chennai North Indian R078) and missing Pune Biryani', () => {
    const chennaiNorthIndian = runSmartRescue({
      restaurants,
      dishes,
      profile: {
        city: 'Chennai',
        diet: 'veg',
        allergens: [],
      },
      flexible: {
        preferredCuisine: 'North Indian',
      },
    });
    expect(chennaiNorthIndian.triggerReason).toBe('restaurant_closed');
    expect(chennaiNorthIndian.rescueTierUsed).toBe('tier_b_preference_pivot');
    expect(chennaiNorthIndian.alternatives.length).toBeGreaterThanOrEqual(2);
    for (const alt of chennaiNorthIndian.alternatives) {
      expect(closedRestaurantIds.has(alt.restaurantId)).toBe(false);
    }

    const puneBiryani = runSmartRescue({
      restaurants,
      dishes,
      profile: {
        city: 'Pune',
        diet: 'veg',
        allergens: [],
        maxBudgetRupees: 400,
      },
      flexible: {
        preferredCuisine: 'Biryani',
        requestedDishName: 'Paneer Biryani',
      },
    });
    expect(puneBiryani.triggerReason).toBe('cuisine_unavailable_in_city');
    expect(puneBiryani.rescueTierUsed).toBe('tier_b_preference_pivot');
    expect(puneBiryani.alternatives.length).toBeGreaterThanOrEqual(2);
    for (const alt of puneBiryani.alternatives) {
      expect(alt.safetyPassport.restaurantCity).toBe('Pune');
      expect(alt.safetyPassport.vegType).toBe('veg');
      expect(alt.priceRupees).toBeLessThanOrEqual(400);
    }

    // Intent 12: Chennai, nonveg, egg allergy, requesting "Egg Fried Rice"
    const chennaiEggFriedRice = runSmartRescue({
      restaurants,
      dishes,
      profile: {
        city: 'Chennai',
        diet: 'nonveg',
        allergens: ['egg'],
      },
      flexible: {
        requestedDishName: 'Egg Fried Rice',
      },
    });
    expect(chennaiEggFriedRice.triggerReason).toBe('hard_safety_conflict');
    expect(chennaiEggFriedRice.alternatives.length).toBeGreaterThanOrEqual(2);
    for (const alt of chennaiEggFriedRice.alternatives) {
      expect(alt.safetyPassport.allergenEvaluation.dishListedAllergens).not.toContain('egg');
      expect(alt.safetyPassport.vegType).not.toBe('egg');
      expect(alt.safetyPassport.isOrderable).toBe(true);
    }
  });

  it('never includes any closed restaurant across any city and handles none_possible gracefully', () => {
    const cities: CityName[] = ['Bengaluru', 'Chennai', 'Delhi', 'Hyderabad', 'Mumbai', 'Pune'];
    for (const city of cities) {
      const rescue = runSmartRescue({
        restaurants,
        dishes,
        profile: {
          city,
          diet: 'jain',
          allergens: ['peanut'],
          maxBudgetRupees: 100,
          maxEtaMinutes: 10,
        },
      });
      for (const alt of rescue.alternatives) {
        expect(closedRestaurantIds.has(alt.restaurantId)).toBe(false);
        expect(alt.safetyPassport.restaurantIsOpen).toBe(true);
        expect(alt.safetyPassport.restaurantCity).toBe(city);
      }
    }

    // Synthetic impossible pool (all dishes contain peanut while user has peanut allergy)
    const impossible = runSmartRescue({
      restaurants: restaurants.filter((r) => r.city === 'Bengaluru'),
      dishes: dishes.filter((d) => d.allergens.includes('peanut')),
      profile: {
        city: 'Bengaluru',
        diet: 'veg',
        allergens: ['peanut'],
      },
    });
    expect(impossible.rescueTierUsed).toBe('none_possible');
    expect(impossible.totalSafeCandidatesEvaluated).toBe(0);
    expect(impossible.alternatives).toEqual([]);
    expect(impossible.clarifyingQuestion).toBeNull();
    expect(impossible.requiresExplicitUserApproval).toBe(true);
  });
});
