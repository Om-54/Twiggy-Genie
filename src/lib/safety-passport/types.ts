import type {
  CityName,
  DatasetVegType,
  DietaryMode,
  DishRow,
  RestaurantRow,
} from '@/lib/database/types';

export type { CityName, DatasetVegType, DietaryMode, DishRow, RestaurantRow };

export type CanonicalAllergen =
  | 'peanut'
  | 'tree_nut'
  | 'dairy'
  | 'gluten'
  | 'soy'
  | 'egg'
  | 'shellfish';

export interface SpicePreference {
  min?: number;
  max?: number;
}

export interface UserConstraintProfile {
  userId?: string;
  city: CityName;
  diet: DietaryMode;
  allergens: string[];
  maxBudgetRupees?: number | null;
  maxEtaMinutes?: number | null;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  spicePreference?: SpicePreference | null;
}

export type SafetyPassportScope =
  | 'dish'
  | 'search_result'
  | 'cart_item'
  | 'cart'
  | 'order_preview';

export type SafetyCheckStatus = 'pass' | 'fail' | 'warn' | 'unknown';

export type SafetyCheckCategory =
  | 'city_match'
  | 'restaurant_availability'
  | 'dietary_compatibility'
  | 'jain_compatibility'
  | 'allergen_check'
  | 'spice_match'
  | 'budget_comparison'
  | 'eta_comparison'
  | 'high_value_threshold'
  | 'metadata_integrity';

export interface SafetyCheckItem {
  id: string;
  category: SafetyCheckCategory;
  label: string;
  status: SafetyCheckStatus;
  hardConstraint: boolean;
  summary: string;
  detail?: string;
  expected?: string;
  actual?: string;
}

export interface NormalizedAllergenResult {
  declaredRaw: string[];
  normalizedCanonical: CanonicalAllergen[];
  unmappedUserAllergens: string[];
}

export interface AllergenEvaluation {
  declaredRaw: string[];
  normalizedCanonical: CanonicalAllergen[];
  unmappedUserAllergens: string[];
  dishListedAllergens: string[];
  matchedAllergens: CanonicalAllergen[];
  nameHeuristicWarnings: CanonicalAllergen[];
  metadataMissing: boolean;
  status: SafetyCheckStatus;
  /**
   * COMPLIANCE RULE:
   * Must be "No listed allergen match" when clear, NEVER "Guaranteed allergy-safe"
   * or "100% allergen-free".
   */
  headline: string;
}

export interface EtaBreakdown {
  prepMinutes: number;
  distanceKm: number;
  travelMinutes: number;
  dispatchBufferMinutes: number;
  totalEtaMinutes: number;
  originCity: CityName;
  usedCityCentroidFallback: boolean;
  targetLat: number;
  targetLng: number;
}

export interface PassportStalenessMetadata {
  cartVersion: number;
  cartHash: string;
  preferencesHash: string;
  passportSignature: string;
  passportGeneratedAt: string;
  isStale: boolean;
  staleReasons: string[];
}

export interface SafetyPassport {
  passportId: string;
  scope: Extract<SafetyPassportScope, 'dish' | 'search_result' | 'cart_item'>;
  overallStatus: SafetyCheckStatus;
  isOrderable: boolean;
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  restaurantCity: CityName;
  restaurantIsOpen: boolean;
  vegType: DatasetVegType;
  jainFriendly: boolean;
  spiceLevel: number;
  unitPriceRupees: number;
  quantity: number;
  lineTotalRupees: number;
  eta: EtaBreakdown;
  allergenEvaluation: AllergenEvaluation;
  checks: SafetyCheckItem[];
  passedChecks: SafetyCheckItem[];
  failedChecks: SafetyCheckItem[];
  warningChecks: SafetyCheckItem[];
  dataLimitations: string[];
  staleness: PassportStalenessMetadata;
}

export interface CartSafetyPassport {
  passportId: string;
  scope: Extract<SafetyPassportScope, 'cart' | 'order_preview'>;
  overallStatus: SafetyCheckStatus;
  isCheckoutAllowed: boolean;
  requiresSecondConfirm: boolean;
  cartId: string | null;
  restaurantId: string | null;
  restaurantName: string | null;
  itemCount: number;
  totalQuantity: number;
  totalRupees: number;
  budgetLimitRupees: number | null;
  budgetDeltaRupees: number | null;
  maxItemEtaMinutes: number;
  targetEtaMinutes: number | null;
  etaDeltaMinutes: number | null;
  perItemPassports: SafetyPassport[];
  checks: SafetyCheckItem[];
  passedChecks: SafetyCheckItem[];
  failedChecks: SafetyCheckItem[];
  warningChecks: SafetyCheckItem[];
  dataLimitations: string[];
  crossContaminationNotice: string;
  staleness: PassportStalenessMetadata;
}

export interface DishPassportInput {
  dish: DishRow;
  restaurant: RestaurantRow;
  profile: UserConstraintProfile;
  scope?: Extract<SafetyPassportScope, 'dish' | 'search_result' | 'cart_item'>;
  quantity?: number;
  cartVersion?: number;
  cartHash?: string;
  now?: Date;
}

export interface CartLineInput {
  dish: DishRow;
  restaurant: RestaurantRow;
  quantity: number;
  unitPriceSnapshot?: number;
}

export interface CartPassportInput {
  cartId?: string | null;
  items: ReadonlyArray<CartLineInput>;
  profile: UserConstraintProfile;
  scope?: Extract<SafetyPassportScope, 'cart' | 'order_preview'>;
  cartVersion?: number;
  expectedCartVersion?: number;
  expectedCartHash?: string;
  expectedPreferencesHash?: string;
  generatedAt?: string;
  now?: Date;
}

export interface StalenessEvaluationInput {
  passport: Pick<SafetyPassport | CartSafetyPassport, 'scope' | 'staleness'>;
  currentCartVersion?: number;
  currentCartHash?: string;
  currentPreferencesHash?: string;
  now?: Date;
  ttlMs?: number;
}

export interface StalenessEvaluationResult {
  isStale: boolean;
  staleReasons: string[];
  ageMs: number;
}
