import { z } from 'zod';
import { CITIES, DIETARY_MODES } from '@/lib/database/types';

export const CitySchema = z.enum(CITIES);
export const DietSchema = z.enum(DIETARY_MODES);

export const RestaurantIdSchema = z
  .string()
  .trim()
  .regex(/^R\d{3}$/, 'Restaurant ID must match R001-R120');

export const DishIdSchema = z
  .string()
  .trim()
  .regex(/^D\d{4}$/, 'Dish ID must match D0001-D3000');

export const ProfileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  delivery_address: z.string().trim().min(2).max(300).optional(),
  city: CitySchema.optional(),
  diet: DietSchema.optional(),
  allergens: z.array(z.string().trim().min(1).max(60)).max(25).optional(),
  default_budget: z.number().int().positive().max(100000).nullable().optional(),
  max_eta_minutes: z.number().int().positive().max(240).nullable().optional(),
  spice_min: z.number().int().min(0).max(5).nullable().optional(),
  spice_max: z.number().int().min(0).max(5).nullable().optional(),
  delivery_lat: z.number().min(-90).max(90).nullable().optional(),
  delivery_lng: z.number().min(-180).max(180).nullable().optional(),
});

export const EvalTokenRequestSchema = z.object({
  diet: DietSchema,
  allergens: z.array(z.string().trim().min(1).max(60)).max(25).default([]),
  city: CitySchema,
  budget: z.number().int().positive().max(100000).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  delivery_address: z.string().trim().min(2).max(300).optional(),
  delivery_lat: z.number().min(-90).max(90).optional(),
  delivery_lng: z.number().min(-180).max(180).optional(),
  label: z.string().trim().max(80).optional(),
});

export const CartMutationSchema = z.object({
  action: z.enum(['add', 'set_quantity', 'remove', 'swap']).default('add'),
  dish_id: DishIdSchema,
  quantity: z.number().int().min(0).max(50).default(1),
  swap_from_dish_id: DishIdSchema.optional(),
  replace_cart: z.boolean().optional().default(false),
  max_budget: z.number().int().positive().max(100000).optional(),
  approve_budget_override: z.boolean().optional().default(false),
});

export const PreviewOrderSchema = z.object({
  delivery_address: z.string().trim().min(2).max(300).optional(),
  delivery_lat: z.number().min(-90).max(90).optional(),
  delivery_lng: z.number().min(-180).max(180).optional(),
  max_budget: z.number().int().positive().max(100000).optional(),
  approve_budget_override: z.boolean().optional().default(false),
});

export const PlaceOrderSchema = z.object({
  confirmation_id: z.string().trim().min(16, 'Invalid confirmation_id'),
  second_confirmation_id: z.string().trim().min(16).optional(),
  confirm_high_value: z.boolean().optional().default(false),
});

export const TrackOrderSchema = z.object({
  order_id: z.string().trim().min(4).max(64),
});

export const CancelOrderSchema = z.object({
  order_id: z.string().trim().min(4).max(64),
  reason: z.string().trim().max(240).optional(),
});
