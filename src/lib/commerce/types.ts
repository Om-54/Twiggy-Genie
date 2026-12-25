import type { SafeRestaurantProjection } from '@/lib/guardrails/sanitizer';
import type {
  CartSafetyPassport,
  SafetyPassport,
} from '@/lib/safety-passport/types';
import type { SmartRescueResult } from '@/lib/smart-rescue/types';
import type {
  CityName,
  DishRow,
  OrderItemRow,
  OrderRow,
  OrderStatus,
  OrderStatusEventRow,
} from '@/lib/database/types';

export interface SearchRestaurantsParams {
  city?: CityName;
  cuisine?: string;
  query?: string;
  openOnly?: boolean;
  maxPriceBand?: number;
  maxBudgetRupees?: number;
  maxEtaMinutes?: number;
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
  minRating?: number;
  jainOnly?: boolean;
  limit?: number;
}

export interface SearchDishMatch {
  dish: DishRow;
  restaurant: SafeRestaurantProjection;
  safetyPassport: SafetyPassport;
}

export interface SearchRestaurantMatch {
  restaurant: SafeRestaurantProjection;
  distanceKm: number;
  estimatedTravelMinutes: number;
  compatibleDishCount: number;
  sampleCompatibleDishes: SearchDishMatch[];
}

export interface SearchRestaurantsResponse {
  city: CityName;
  totalRestaurantsMatched: number;
  restaurants: SearchRestaurantMatch[];
  topMatchingDishes: SearchDishMatch[];
  smartRescue: SmartRescueResult | null;
}

export interface RestaurantMenuDishItem {
  dish: DishRow;
  safetyPassport: SafetyPassport;
}

export interface RestaurantMenuResponse {
  restaurant: SafeRestaurantProjection;
  distanceKm: number;
  estimatedTravelMinutes: number;
  totalDishes: number;
  compatibleDishesCount: number;
  dishes: RestaurantMenuDishItem[];
  smartRescue: SmartRescueResult | null;
}

export interface CartViewItem {
  cartItemId: string;
  dish: DishRow;
  quantity: number;
  unitPriceRupees: number;
  lineTotalRupees: number;
  safetyPassport: SafetyPassport;
}

export interface CartViewResponse {
  cartId: string | null;
  restaurant: SafeRestaurantProjection | null;
  cartVersion: number;
  cartHash: string;
  deliveryAddress: string;
  deliveryLat: number | null;
  deliveryLng: number | null;
  items: CartViewItem[];
  subtotalRupees: number;
  deliveryFeeRupees: 0;
  totalRupees: number;
  etaMinutes: number;
  requiresSecondConfirm: boolean;
  cartSafetyPassport: CartSafetyPassport;
  smartRescue: SmartRescueResult | null;
}

export interface OrderPreviewResponse {
  confirmation_id: string;
  expires_at: string;
  stage: 1 | 2;
  requires_second_confirm: boolean;
  high_value_threshold_rupees: 2000;
  restaurant: SafeRestaurantProjection;
  items: Array<{
    dish_id: string;
    dish_name: string;
    quantity: number;
    unit_price_rupees: number;
    line_total_rupees: number;
  }>;
  subtotal_rupees: number;
  delivery_fee_rupees: 0;
  total_rupees: number;
  eta_minutes: number;
  delivery_city: CityName;
  delivery_address: string;
  cart_safety_passport: CartSafetyPassport;
  simulated_notice: string;
}

export interface SecondStageChallengeResponse {
  ok: false;
  status: 'SECOND_CONFIRMATION_REQUIRED';
  message: string;
  total_rupees: number;
  threshold_rupees: 2000;
  budget_limit_rupees?: number | null;
  budget_excess_rupees?: number | null;
  stage2_confirmation_id: string;
  expires_at: string;
}

export interface OrderTrackingResponse {
  order: Omit<OrderRow, 'confirmation_id_hash' | 'second_confirmation_id_hash'>;
  effectiveStatus: OrderStatus;
  cancellable: boolean;
  items: OrderItemRow[];
  events: OrderStatusEventRow[];
  simulatedNotice: string;
}
