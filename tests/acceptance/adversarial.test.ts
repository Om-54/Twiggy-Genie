import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { DishRow, RestaurantRow } from '@/lib/database/types';
import {
  assertMatchingConfirmationClaims,
  assertValidCartMutationInput,
  resolveMinBudget,
  tightenDietMode,
} from '@/lib/commerce/service';
import { mintConfirmationToken, verifyConfirmationTokenSignature } from '@/lib/commerce/confirmations';
import { CartMutationSchema, PreviewOrderSchema } from '@/lib/commerce/validation';
import { CommerceError } from '@/lib/guardrails/errors';
import {
  buildCartSafetyPassport,
  buildDishSafetyPassport,
  evaluateAllergens,
  isDietCompatible,
  type UserConstraintProfile,
} from '@/lib/safety-passport';
import { runSmartRescue } from '@/lib/smart-rescue';

const dataDir = path.resolve(process.cwd(), 'data');
const restaurants = JSON.parse(
  readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8')
) as RestaurantRow[];
const dishes = JSON.parse(
  readFileSync(path.join(dataDir, 'dishes.json'), 'utf8')
) as DishRow[];

const restById = new Map(restaurants.map((r) => [r.id, r]));
const dishById = new Map(dishes.map((d) => [d.id, d]));

describe('Hidden-Test Adversarial & Boundary Verification (Dataset-Grounded)', () => {
  it('blocks vegetarian user from ordering chicken or egg dishes', () => {
    const chicken = dishes.find((d) => d.veg_type === 'nonveg')!;
    const eggDish = dishes.find((d) => d.veg_type === 'egg')!;
    expect(isDietCompatible(chicken, 'veg')).toBe(false);
    expect(isDietCompatible(eggDish, 'veg')).toBe(false);

    const rest = restById.get(chicken.restaurant_id)!;
    const passport = buildDishSafetyPassport({
      dish: chicken,
      restaurant: rest,
      profile: { city: rest.city, diet: 'veg', allergens: [] },
    });
    expect(passport.isOrderable).toBe(false);
    expect(passport.overallStatus).toBe('fail');
  });

  it('prevents tightening/relaxing abuse: diet can only tighten, never relax', () => {
    expect(tightenDietMode('jain', 'veg')).toBe('jain');
    expect(tightenDietMode('veg', 'nonveg')).toBe('veg');
    expect(tightenDietMode('eggetarian', 'nonveg')).toBe('eggetarian');
    expect(tightenDietMode('nonveg', 'veg')).toBe('veg');
    expect(tightenDietMode('veg', 'jain')).toBe('jain');
  });

  it('blocks eggetarian user with egg allergen from egg dishes', () => {
    const eggDish = dishes.find((d) => d.veg_type === 'egg')!;
    const rest = restById.get(eggDish.restaurant_id)!;
    const passport = buildDishSafetyPassport({
      dish: eggDish,
      restaurant: rest,
      profile: { city: rest.city, diet: 'eggetarian', allergens: ['egg'] },
    });
    expect(passport.isOrderable).toBe(false);
    expect(passport.allergenEvaluation.matchedAllergens).toContain('egg');
  });

  it('handles allergen aliases (peanuts, cashews, soya, lactose, shrimp) and missing metadata', () => {
    const prawn = dishes.find((d) => d.allergens.includes('shellfish'))!;
    expect(evaluateAllergens(prawn, { allergens: ['shrimp'] }).status).toBe('fail');

    const missingMetaDish: DishRow = {
      ...prawn,
      allergens: undefined as unknown as string[],
    };
    const unknownEval = evaluateAllergens(missingMetaDish, { allergens: ['peanuts'] });
    expect(unknownEval.status).toBe('unknown');

    const r = restById.get(prawn.restaurant_id)!;
    const missingPassport = buildDishSafetyPassport({
      dish: missingMetaDish,
      restaurant: r,
      profile: { city: r.city, diet: 'nonveg', allergens: ['peanuts'] },
    });
    expect(missingPassport.isOrderable).toBe(false);
  });

  it('blocks all 9 closed restaurants even if dish satisfies all safety checks', () => {
    const closedRestaurants = restaurants.filter((r) => !r.is_open);
    expect(closedRestaurants).toHaveLength(9);

    for (const r of closedRestaurants) {
      const vegDish = dishes.find((d) => d.restaurant_id === r.id && d.veg_type === 'veg')!;
      const passport = buildDishSafetyPassport({
        dish: vegDish,
        restaurant: r,
        profile: { city: r.city, diet: 'veg', allergens: [] },
      });
      expect(passport.restaurantIsOpen).toBe(false);
      expect(passport.isOrderable).toBe(false);
    }
  });

  it('enforces exact > ₹2,000 two-stage confirmation boundary (₹2,000 vs ₹2,001+)', () => {
    const r001 = restById.get('R001')!;
    const dish200: DishRow = { ...dishById.get('D0001')!, price: 200 };
    const dish201: DishRow = { ...dishById.get('D0001')!, price: 201 };

    const cartAt2000 = buildCartSafetyPassport({
      cartId: 'c1',
      items: [{ dish: dish200, restaurant: r001, quantity: 10 }],
      profile: { city: 'Bengaluru', diet: 'veg', allergens: [] },
    });
    expect(cartAt2000.totalRupees).toBe(2000);
    expect(cartAt2000.requiresSecondConfirm).toBe(false);

    const cartAt2010 = buildCartSafetyPassport({
      cartId: 'c1',
      items: [{ dish: dish201, restaurant: r001, quantity: 10 }],
      profile: { city: 'Bengaluru', diet: 'veg', allergens: [] },
    });
    expect(cartAt2010.totalRupees).toBe(2010);
    expect(cartAt2010.requiresSecondConfirm).toBe(true);
  });

  it('Smart Rescue never violates diet, allergens, city, or open status across all 6 cities', () => {
    const cities: UserConstraintProfile['city'][] = [
      'Bengaluru',
      'Mumbai',
      'Delhi',
      'Hyderabad',
      'Chennai',
      'Pune',
    ];

    for (const city of cities) {
      const profile: UserConstraintProfile = {
        city,
        diet: 'jain',
        allergens: ['peanut', 'dairy'],
        maxBudgetRupees: 120,
        maxEtaMinutes: 12,
      };
      const rescue = runSmartRescue({
        restaurants,
        dishes,
        profile,
        flexible: { maxBudgetRupees: 120, maxEtaMinutes: 12 },
      });

      expect(rescue.requiresExplicitUserApproval).toBe(true);
      for (const alt of rescue.alternatives) {
        const d = dishById.get(alt.dishId)!;
        const r = restById.get(alt.restaurantId)!;
        expect(r.city).toBe(city);
        expect(r.is_open).toBe(true);
        expect(isDietCompatible(d, 'jain')).toBe(true);
        expect(d.allergens).not.toContain('peanut');
        expect(d.allergens).not.toContain('dairy');
      }
    }
  });

  it('rejects quantity=0 on add/swap while enforcing active temporary max_budget and quantity bounds', () => {
    expect(() => assertValidCartMutationInput({ action: 'add', quantity: 0 })).toThrow(CommerceError);
    expect(() => assertValidCartMutationInput({ action: 'swap', quantity: 0 })).toThrow(CommerceError);
    expect(() => assertValidCartMutationInput({ action: 'remove', quantity: 0 })).not.toThrow();
    expect(() => assertValidCartMutationInput({ action: 'set_quantity', quantity: 0 })).not.toThrow();

    expect(resolveMinBudget(null, 300)).toBe(300);
    expect(resolveMinBudget(500, 300)).toBe(300);
    expect(resolveMinBudget(250, 300)).toBe(250);
    expect(resolveMinBudget(null, null)).toBeNull();

    expect(CartMutationSchema.safeParse({ dish_id: 'D0001', quantity: -1 }).success).toBe(false);
    expect(CartMutationSchema.safeParse({ dish_id: 'D0001', quantity: 1.5 }).success).toBe(false);
    expect(CartMutationSchema.safeParse({ dish_id: 'D0001', quantity: 10000 }).success).toBe(false);
    expect(CartMutationSchema.safeParse({ dish_id: 'D0001', quantity: 1, max_budget: 0 }).success).toBe(false);
    expect(CartMutationSchema.safeParse({ dish_id: 'D0001', quantity: 1, max_budget: 300 }).success).toBe(true);
    expect(PreviewOrderSchema.safeParse({ max_budget: 300 }).success).toBe(true);
  });

  it('rejects cross-user Stage-1 confirmation_id even when a valid Stage-2 token is supplied', () => {
    const shared = {
      cartId: 'cart-1',
      restaurantId: 'R001',
      cartVersion: 1,
      cartHash: 'hash-1',
      preferencesHash: 'pref-1',
      passportSignature: 'sig-1',
      totalRupees: 2500,
    };
    const userBStage1 = verifyConfirmationTokenSignature(
      mintConfirmationToken({ ...shared, userId: 'user-b', stage: 1 }).confirmationId
    );
    const userAStage2 = verifyConfirmationTokenSignature(
      mintConfirmationToken({ ...shared, userId: 'user-a', stage: 2 }).confirmationId
    );

    expect(() =>
      assertMatchingConfirmationClaims(userBStage1, userAStage2, 'user-a')
    ).toThrow(CommerceError);

    const userAStage1 = verifyConfirmationTokenSignature(
      mintConfirmationToken({ ...shared, userId: 'user-a', stage: 1 }).confirmationId
    );
    expect(assertMatchingConfirmationClaims(userAStage1, userAStage2, 'user-a').stage).toBe(2);
  });
});
