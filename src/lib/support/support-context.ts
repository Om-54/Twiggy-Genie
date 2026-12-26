import type { SupportRouteKey } from './types';

export interface SupportContextMeta {
  routeKey: SupportRouteKey;
  restaurantId?: string;
  orderId?: string;
  dishId?: string;
}

export function deriveRouteKeyFromPathname(pathname: string): SupportRouteKey {
  const clean = pathname.split('?')[0]?.trim() || '/';
  if (clean === '/') return 'landing';
  if (clean === '/restaurants') return 'restaurants';
  if (clean.startsWith('/restaurants/')) return 'menu';
  if (clean === '/cart') return 'cart';
  if (clean === '/checkout') return 'checkout';
  if (clean === '/orders') return 'orders';
  if (clean.startsWith('/orders/')) return 'order_tracking';
  if (clean === '/profile') return 'profile';
  if (clean === '/genie') return 'genie';
  if (clean === '/login' || clean === '/auth/login') return 'login';
  if (clean === '/signup' || clean === '/auth/signup') return 'signup';
  return 'other';
}

export function sanitizeSupportPageContext(raw?: {
  pathname?: string;
  routeKey?: SupportRouteKey;
  restaurantId?: string;
  orderId?: string;
  dishId?: string;
}): SupportContextMeta {
  const rawPathname = typeof raw?.pathname === 'string' ? raw.pathname.slice(0, 120) : '/';
  const pathname = rawPathname.split('?')[0]?.trim() || '/';
  const routeKey = raw?.routeKey ?? deriveRouteKeyFromPathname(pathname);

  let restaurantId =
    raw?.restaurantId && /^R\d{3}$/.test(raw.restaurantId) ? raw.restaurantId : undefined;
  let orderId =
    raw?.orderId && /^ORD-[A-Z0-9]{4,20}$/.test(raw.orderId) ? raw.orderId : undefined;
  const dishId = raw?.dishId && /^D\d{4}$/.test(raw.dishId) ? raw.dishId : undefined;

  if (!restaurantId && routeKey === 'menu') {
    const match = /^\/restaurants\/(R\d{3})(?:\/|$)/.exec(pathname);
    if (match?.[1]) restaurantId = match[1];
  }
  if (!orderId && routeKey === 'order_tracking') {
    const match = /^\/orders\/(ORD-[A-Z0-9]{4,20})(?:\/|$)/.exec(pathname);
    if (match?.[1]) orderId = match[1];
  }

  return { routeKey, restaurantId, orderId, dishId };
}

export function getContextualWelcome(
  ctx: SupportContextMeta,
  authenticated: boolean
): {
  headline: string;
  cue: string;
  suggestions: string[];
} {
  switch (ctx.routeKey) {
    case 'menu':
      return {
        headline: 'Hi, how can I help you today?',
        cue: 'Need help choosing a dish that fits your dietary rules or allergens?',
        suggestions: [
          'Why was a dish blocked?',
          'How does Safety Passport work?',
          'Can I order from two kitchens?',
        ],
      };
    case 'cart':
      return {
        headline: 'Hi, how can I help you today?',
        cue: 'Would you like help reviewing your cart total, budget, or delivery estimate?',
        suggestions: [
          'Why is my cart above my budget?',
          'Are there extra delivery charges?',
          'How do I review and confirm?',
        ],
      };
    case 'checkout':
      return {
        headline: 'Hi, how can I help you today?',
        cue: 'Need help understanding the Safety confirmation step or over-₹2,000 review?',
        suggestions: [
          'Why is additional confirmation required?',
          'Why did my confirmation expire?',
          'Will any real money be charged?',
        ],
      };
    case 'order_tracking':
    case 'orders':
      return {
        headline: 'Hi, how can I help you today?',
        cue: 'Would you like to check your latest order status or see cancellation options?',
        suggestions: [
          'What is my current order status?',
          'How do I cancel my order?',
          'What do the order statuses mean?',
        ],
      };
    case 'profile':
      return {
        headline: 'Hi, how can I help you today?',
        cue: 'Need help updating your diet, allergies, city, or delivery address?',
        suggestions: [
          'Show me how to change my diet',
          'How do I add a peanut allergy?',
          'What does Jain-friendly mean?',
        ],
      };
    case 'login':
    case 'signup':
      return {
        headline: 'Hi, how can I help you today?',
        cue: 'Having trouble signing in or setting up your account preferences?',
        suggestions: [
          'How do I sign in with Google?',
          'Why am I unable to sign in?',
          'What cities are supported?',
        ],
      };
    case 'genie':
      return {
        headline: 'Hi, how can I help you today?',
        cue: 'I can explain how Genie works, Smart Rescue alternatives, or guide you around the site.',
        suggestions: [
          'What is the difference between Genie and Twiggy Care?',
          'How does Smart Rescue work?',
          authenticated ? 'Where is my order?' : 'How do I place my first order?',
        ],
      };
    default:
      return {
        headline: 'Hi, how can I help you today?',
        cue: 'Ask about ordering, safety checks, allergies, budgets, or your simulated deliveries.',
        suggestions: [
          'How do I place my first order?',
          'Is payment or delivery real?',
          'What cities are supported?',
        ],
      };
  }
}
