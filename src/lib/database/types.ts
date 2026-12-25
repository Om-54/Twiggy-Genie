export const CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
] as const;

export type CityName = (typeof CITIES)[number];

export const DIETARY_MODES = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type DietaryMode = (typeof DIETARY_MODES)[number];

export const DATASET_VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;
export type DatasetVegType = (typeof DATASET_VEG_TYPES)[number];

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface RestaurantRow {
  id: string;
  name: string;
  city: CityName;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface DishRow {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: DatasetVegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface ProfileRow {
  user_id: string;
  name: string;
  email: string;
  delivery_address: string;
  city: CityName;
  diet: DietaryMode;
  allergens: string[];
  default_budget: number | null;
  max_eta_minutes: number | null;
  spice_min: number | null;
  spice_max: number | null;
  delivery_lat: number | null;
  delivery_lng: number | null;
  is_eval: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface CartRow {
  id: string;
  user_id: string;
  restaurant_id: string | null;
  cart_version: number;
  canonical_hash: string;
  active_budget_rupees?: number | null;
  delivery_address: string;
  delivery_lat: number | null;
  delivery_lng: number | null;
  updated_at?: string;
}

export interface CartItemRow {
  id: string;
  cart_id: string;
  dish_id: string;
  quantity: number;
  unit_price_snapshot: number;
}

export interface OrderConfirmationRow {
  id: string;
  token_hash: string;
  user_id: string;
  cart_id: string;
  restaurant_id: string;
  cart_version: number;
  cart_hash: string;
  preferences_hash: string;
  passport_signature: string;
  total_rupees: number;
  stage: 1 | 2;
  requires_second_confirm: boolean;
  parent_confirmation_id: string | null;
  passport_snapshot: Record<string, unknown>;
  status: 'pending' | 'consumed' | 'expired' | 'invalidated';
  expires_at: string;
  consumed_at: string | null;
  created_at: string;
}

export interface OrderRow {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: OrderStatus;
  subtotal_rupees: number;
  delivery_fee_rupees: number;
  total_rupees: number;
  eta_minutes: number;
  delivery_city: CityName;
  delivery_address: string;
  delivery_lat: number | null;
  delivery_lng: number | null;
  confirmation_id_hash: string;
  second_confirmation_id_hash: string | null;
  safety_passport_snapshot: Record<string, unknown>;
  is_simulated: boolean;
  manual_stage_override: OrderStatus | null;
  placed_at: string;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItemRow {
  id: string;
  order_id: string;
  dish_id: string;
  dish_name: string;
  quantity: number;
  unit_price_rupees: number;
  line_total_rupees: number;
  veg_type: DatasetVegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
}

export interface OrderStatusEventRow {
  id: string;
  order_id: string;
  user_id: string;
  status: OrderStatus;
  note: string;
  occurred_at: string;
}
