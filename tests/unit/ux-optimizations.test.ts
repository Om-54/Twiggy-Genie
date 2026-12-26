import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveFoodPhoto } from '@/lib/commerce/food-images';
import {
  formatAllergenLabel,
  formatOrderStatusLabel,
  getPassportHeadline,
} from '@/lib/commerce/formatters';
import { resolveEffectiveCartBudget, tightenDietMode } from '@/lib/commerce/service';
import type { DishRow, RestaurantRow } from '@/lib/database/types';
import { buildDishSafetyPassport } from '@/lib/safety-passport';
import { runSmartRescue } from '@/lib/smart-rescue';

const SAMPLE_RESTAURANT: RestaurantRow = {
  id: 'R049',
  name: 'Chaat House 49',
  city: 'Pune',
  cuisine: 'North Indian',
  description: 'Authentic North Indian kitchen.',
  lat: 18.5204,
  lng: 73.8567,
  rating: 4.3,
  open_hours: '10:00-23:00',
  is_open: true,
  price_band: 2,
};

const NONVEG_DISH: DishRow = {
  id: 'D1202',
  restaurant_id: 'R049',
  name: 'Butter Chicken',
  veg_type: 'nonveg',
  jain_friendly: false,
  spice_level: 3,
  allergens: ['dairy'],
  price: 290,
  prep_minutes: 20,
  rating: 4.6,
};

const NON_JAIN_VEG_DISH: DishRow = {
  id: 'D1205',
  restaurant_id: 'R049',
  name: 'Pav Bhaji (Special)',
  veg_type: 'veg',
  jain_friendly: false,
  spice_level: 3,
  allergens: ['dairy'],
  price: 114,
  prep_minutes: 15,
  rating: 4.4,
};

const JAIN_VEG_DISH: DishRow = {
  id: 'D1208',
  restaurant_id: 'R049',
  name: 'Jain Paneer Masala',
  veg_type: 'veg',
  jain_friendly: true,
  spice_level: 2,
  allergens: ['dairy'],
  price: 220,
  prep_minutes: 15,
  rating: 4.5,
};

describe('UX, Budget Override & Safety Regression Guarantees', () => {
  it('honors an explicitly approved active cart budget above default budget unless explicitly capped tighter', () => {
    // User profile budget ₹450, approved cart override raised ceiling to ₹2176
    expect(resolveEffectiveCartBudget(450, 2176, undefined)).toBe(2176);
    expect(resolveEffectiveCartBudget(450, 544, null)).toBe(544);
    // Explicit stricter conversation cap (₹300) still tightens strictly below ₹450 and ₹2176
    expect(resolveEffectiveCartBudget(450, 2176, 300)).toBe(300);
    // Without active override, uses profile default budget
    expect(resolveEffectiveCartBudget(450, null, undefined)).toBe(450);
  });

  it('prevents non-Jain dishes from leaking into Smart Rescue when Jain preference is tightened', () => {
    const tightenedDiet = tightenDietMode('veg', 'jain');
    expect(tightenedDiet).toBe('jain');

    const rescue = runSmartRescue({
      restaurants: [SAMPLE_RESTAURANT],
      dishes: [NONVEG_DISH, NON_JAIN_VEG_DISH, JAIN_VEG_DISH],
      profile: {
        city: 'Pune',
        diet: tightenedDiet,
        allergens: ['peanut'],
        maxBudgetRupees: 100,
        maxEtaMinutes: 10,
      },
      flexible: {
        maxBudgetRupees: 100,
        maxEtaMinutes: 10,
      },
    });

    expect(rescue.alternatives.length).toBe(1);
    expect(rescue.alternatives[0]?.dishId).toBe('D1208');
    expect(rescue.alternatives[0]?.safetyPassport.jainFriendly).toBe(true);
  });

  it('surfaces explicit dietary exclusion reason instead of allergen pass headline for blocked dishes', () => {
    const passport = buildDishSafetyPassport({
      dish: NONVEG_DISH,
      restaurant: SAMPLE_RESTAURANT,
      profile: {
        city: 'Pune',
        diet: 'veg',
        allergens: ['peanut'],
      },
      scope: 'dish',
    });

    expect(passport.overallStatus).toBe('fail');
    const headline = getPassportHeadline(passport);
    expect(headline.toLowerCase()).not.toContain('no listed allergen match');
    expect(headline.toLowerCase()).toMatch(/veg|excluded|does not match/i);
  });

  it('formats allergens, order statuses, and curated WebP culinary assets cleanly', () => {
    expect(formatAllergenLabel('tree_nut')).toBe('Tree Nuts');
    expect(formatOrderStatusLabel('OUT_FOR_DELIVERY')).toBe('Out for Delivery');

    const dosaPhoto = resolveFoodPhoto({ dishName: 'Mysore Masala Dosa', cuisine: 'South Indian', vegType: 'veg' });
    const biryaniPhoto = resolveFoodPhoto({ dishName: 'Chicken Biryani', cuisine: 'Biryani', vegType: 'nonveg' });
    const dessertPhoto = resolveFoodPhoto({ dishName: 'Gulab Jamun', cuisine: 'Desserts', vegType: 'veg' });

    expect(dosaPhoto.src).toBe('/images/food/south-indian-dosa.webp');
    expect(biryaniPhoto.src).toBe('/images/food/biryani-nonveg.webp');
    expect(dessertPhoto.src).toBe('/images/food/indian-desserts.webp');

    for (const rel of [dosaPhoto.src, biryaniPhoto.src, dessertPhoto.src]) {
      const fullPath = path.join(process.cwd(), 'public', rel.replace(/^\//, ''));
      expect(fs.existsSync(fullPath)).toBe(true);
    }
  });
});
