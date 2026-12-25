import type { CityName, DietaryMode, DishRow, RestaurantRow } from '@/lib/database/types';
import type {
  CanonicalAllergen,
  SafetyPassport,
  UserConstraintProfile,
} from '@/lib/safety-passport/types';

export type RelaxedDimension = 'budget' | 'eta' | 'spice' | 'cuisine';

export interface HardConstraintSummary {
  city: CityName;
  requireOpenRestaurant: true;
  diet: DietaryMode;
  excludedAllergensCanonical: CanonicalAllergen[];
  unmappedAllergens: string[];
  lockedHardNote: string;
}

export interface FlexibleConstraintInput {
  maxBudgetRupees?: number | null;
  maxEtaMinutes?: number | null;
  preferredCuisine?: string | null;
  minSpiceLevel?: number | null;
  maxSpiceLevel?: number | null;
  requestedDishName?: string | null;
  requestedRestaurantName?: string | null;
}

export interface TradeoffDelta {
  budgetDeltaRupees: number;
  etaDeltaMinutes: number;
  spiceDelta: number;
  cuisineMatched: boolean;
  relaxedDimensions: RelaxedDimension[];
  explanation: string;
}

export type RescueArchetype =
  | 'budget_preserving'
  | 'fastest_eta'
  | 'balanced_knee'
  | 'safe_cuisine_substitute';

export interface SmartRescueAlternative {
  rank: number;
  archetype: RescueArchetype;
  archetypeLabel: string;
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  cuisine: string;
  priceRupees: number;
  etaMinutes: number;
  rating: number;
  spiceLevel: number;
  tradeoff: TradeoffDelta;
  safetyPassport: SafetyPassport;
  whySuggested: string;
}

export interface SmartRescueClarifyingQuestion {
  question: string;
  suggestedQuickReplies: Array<{
    label: string;
    actionType: 'select_alternative' | 'update_flexible_filter';
    dishId?: string;
    updatedBudgetRupees?: number;
    updatedMaxEtaMinutes?: number;
  }>;
}

export type SmartRescueTriggerReason =
  | 'no_exact_match'
  | 'hard_safety_conflict'
  | 'restaurant_closed'
  | 'cuisine_unavailable_in_city'
  | 'all_cuisine_dishes_contain_allergen';

export interface SmartRescueResult {
  triggered: boolean;
  triggerReason: SmartRescueTriggerReason;
  triggerExplanation: string;
  hardConstraintsPreserved: HardConstraintSummary;
  flexibleConstraintsRequested: FlexibleConstraintInput;
  rescueTierUsed: 'tier_a_numeric_only' | 'tier_b_preference_pivot' | 'none_possible';
  totalSafeCandidatesEvaluated: number;
  paretoFrontierSize: number;
  dominatedEliminatedCount: number;
  alternatives: SmartRescueAlternative[];
  clarifyingQuestion: SmartRescueClarifyingQuestion | null;
  requiresExplicitUserApproval: true;
}

export interface SmartRescueInput {
  restaurants: ReadonlyArray<RestaurantRow>;
  dishes: ReadonlyArray<DishRow>;
  profile: UserConstraintProfile;
  flexible?: FlexibleConstraintInput;
  triggerReason?: SmartRescueTriggerReason;
  now?: Date;
}
