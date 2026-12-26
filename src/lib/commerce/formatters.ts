import type { DietaryMode, OrderStatus } from '@/lib/database/types';
import type { SafetyPassport } from '@/lib/safety-passport/types';

const ALLERGEN_LABELS: Record<string, string> = {
  peanut: 'Peanuts',
  tree_nut: 'Tree Nuts',
  dairy: 'Dairy',
  gluten: 'Gluten',
  soy: 'Soy',
  egg: 'Eggs',
  shellfish: 'Shellfish',
};

export function formatAllergenLabel(code: string): string {
  const clean = code.trim().toLowerCase();
  if (ALLERGEN_LABELS[clean]) return ALLERGEN_LABELS[clean];
  return clean.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatDietLabel(diet: DietaryMode | string): string {
  switch (diet) {
    case 'veg':
      return 'Vegetarian';
    case 'jain':
      return 'Jain Pure Veg';
    case 'eggetarian':
      return 'Eggetarian';
    case 'nonveg':
      return 'All Foods';
    default:
      return String(diet);
  }
}

export function formatOrderStatusLabel(status: OrderStatus | string): string {
  switch (status) {
    case 'PLACED':
      return 'Order Placed';
    case 'ACCEPTED':
      return 'Kitchen Accepted';
    case 'PREPARING':
      return 'Preparing Food';
    case 'OUT_FOR_DELIVERY':
      return 'Out for Delivery';
    case 'DELIVERED':
      return 'Delivered';
    case 'CANCELLED':
      return 'Cancelled';
    default:
      return String(status).replace(/_/g, ' ');
  }
}

/**
 * Returns a truthful, unambiguous one-line collapsed summary for a dish Safety Passport.
 * Distinguishes dietary blocks, kitchen closures, allergen exclusions, and verified passes
 * without ever falsely implying an excluded dish passed just because it has no listed peanut tag.
 */
export function getPassportHeadline(passport: SafetyPassport): string {
  if (passport.overallStatus === 'pass') {
    return passport.allergenEvaluation.headline || 'No listed allergen match';
  }
  const dietFail = passport.failedChecks.find(
    (c) => c.category === 'dietary_compatibility' || c.category === 'jain_compatibility'
  );
  if (dietFail) {
    return dietFail.summary;
  }
  const allergenFail = passport.failedChecks.find((c) => c.category === 'allergen_check');
  if (allergenFail) {
    return allergenFail.summary;
  }
  const availFail = passport.failedChecks.find(
    (c) => c.category === 'restaurant_availability' || c.category === 'city_match'
  );
  if (availFail) {
    return availFail.summary;
  }
  const budgetWarn = passport.checks.find(
    (c) => c.category === 'budget_comparison' && c.status !== 'pass'
  );
  if (budgetWarn) {
    return budgetWarn.summary;
  }
  return passport.allergenEvaluation.headline || 'Review Safety Passport details';
}
