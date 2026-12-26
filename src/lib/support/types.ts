import { z } from 'zod';

export type SupportCategory = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

export type SupportRouteKey =
  | 'landing'
  | 'restaurants'
  | 'menu'
  | 'cart'
  | 'checkout'
  | 'order_tracking'
  | 'orders'
  | 'profile'
  | 'genie'
  | 'login'
  | 'signup'
  | 'other';

export type SupportActionId =
  | 'open_home'
  | 'open_restaurants'
  | 'open_cart'
  | 'open_checkout'
  | 'open_orders'
  | 'open_order_detail'
  | 'open_profile'
  | 'open_genie'
  | 'open_login'
  | 'open_signup';

export type SupportGuideId =
  | 'guide_change_diet'
  | 'guide_add_allergens'
  | 'guide_budget'
  | 'guide_address'
  | 'guide_search_food'
  | 'guide_review_cart'
  | 'guide_checkout_confirm'
  | 'guide_track_order'
  | 'guide_ask_genie'
  | 'guide_sign_in';

export interface SupportPageContext {
  routeKey: SupportRouteKey;
  restaurantId?: string;
  orderId?: string;
  dishId?: string;
}

export interface SupportActionLink {
  id: SupportActionId;
  label: string;
  href: string;
  variant?: 'primary' | 'secondary' | 'guide';
  guideId?: SupportGuideId;
}

export interface SupportGuideStep {
  target: string;
  title: string;
  description: string;
}

export interface SupportGuideDefinition {
  id: SupportGuideId;
  title: string;
  route: string;
  steps: SupportGuideStep[];
}

export type SupportCardPayload =
  | {
      type: 'order_status';
      orderId: string;
      restaurantName: string;
      status: string;
      statusLabel: string;
      etaMinutes: number | null;
      totalRupees: number;
      cancellable: boolean;
      isSimulated: boolean;
    }
  | {
      type: 'account_assistance';
      city: string;
      diet: string;
      allergens: string[];
      defaultBudget: number | null;
    }
  | {
      type: 'budget_assistance';
      cartTotalRupees: number;
      approvedBudgetRupees: number | null;
      deltaRupees: number;
      restaurantName: string | null;
      itemCount: number;
    }
  | {
      type: 'food_safety';
      title: string;
      dietMode: string;
      listedAllergens: string[];
      dishName?: string;
      dishId?: string;
      blocked: boolean;
      reasons: string[];
      disclaimer: string;
    }
  | {
      type: 'smart_rescue';
      reason: string;
      candidates: Array<{
        dishId: string;
        dishName: string;
        restaurantName: string;
        priceRupees: number;
        etaMinutes: number;
        deltaSummary: string;
      }>;
      question: string;
    }
  | {
      type: 'genie_handoff';
      draftQuery: string;
      note: string;
    };

export type SupportResponseSource =
  | 'faq_knowledge_base'
  | 'verified_account_data'
  | 'ai_grounded'
  | 'faq_fallback';

export interface SupportChatResponse {
  ok: true;
  reply: string;
  source: SupportResponseSource;
  authenticated: boolean;
  requiresAuth?: boolean;
  suggestions: string[];
  actions: SupportActionLink[];
  guide?: SupportGuideDefinition;
  cards: SupportCardPayload[];
  issueSummary?: string;
}

export const SupportMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string().trim().min(1).max(600),
});

export const SupportChatRequestSchema = z.object({
  message: z.string().trim().min(1, 'Please type a question for Twiggy Care.').max(500),
  history: z.array(SupportMessageSchema).max(12).optional().default([]),
  context: z
    .object({
      pathname: z.string().trim().max(160).optional(),
      routeKey: z
        .enum([
          'landing',
          'restaurants',
          'menu',
          'cart',
          'checkout',
          'order_tracking',
          'orders',
          'profile',
          'genie',
          'login',
          'signup',
          'other',
        ])
        .optional(),
      restaurantId: z.string().trim().regex(/^R\d{3}$/).optional(),
      orderId: z.string().trim().regex(/^ORD-[A-Z0-9]{4,20}$/).optional(),
      dishId: z.string().trim().regex(/^D\d{4}$/).optional(),
    })
    .optional(),
});
