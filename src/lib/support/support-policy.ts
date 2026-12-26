import { sanitizeCatalogDescription, redactSecrets } from '@/lib/guardrails/sanitizer';
import { assertNoProhibitedSafetyCopy } from '@/lib/safety-passport';
import type { SupportActionId, SupportActionLink, SupportGuideDefinition, SupportGuideId } from './types';

const ACTION_DEFINITIONS: Record<SupportActionId, Omit<SupportActionLink, 'id'>> = {
  open_home: { label: 'Open Homepage', href: '/', variant: 'secondary' },
  open_restaurants: { label: 'Browse Kitchens', href: '/restaurants', variant: 'primary' },
  open_cart: { label: 'Review Cart', href: '/cart', variant: 'primary' },
  open_checkout: { label: 'Open Checkout', href: '/checkout', variant: 'primary' },
  open_orders: { label: 'View Order History', href: '/orders', variant: 'primary' },
  open_order_detail: { label: 'View Tracking', href: '/orders', variant: 'primary' },
  open_profile: { label: 'Open My Profile', href: '/profile', variant: 'primary' },
  open_genie: { label: 'Open Genie', href: '/genie', variant: 'primary' },
  open_login: { label: 'Sign in', href: '/login', variant: 'primary' },
  open_signup: { label: 'Create Account', href: '/signup', variant: 'secondary' },
};

export const SUPPORT_GUIDES: Record<SupportGuideId, SupportGuideDefinition> = {
  guide_change_diet: {
    id: 'guide_change_diet',
    title: 'Show me how: Change Dietary Preference',
    route: '/profile',
    steps: [
      {
        target: 'profile-diet',
        title: 'Choose your dietary preference',
        description: 'Pick Vegetarian, Jain, Eggetarian, or Non-Veg. Safety Passport enforces this everywhere automatically.',
      },
      {
        target: 'profile-save',
        title: 'Save your Safety Profile',
        description: 'Click Save Safety Profile so open cart items and Genie results re-check immediately.',
      },
    ],
  },
  guide_add_allergens: {
    id: 'guide_add_allergens',
    title: 'Show me how: Add Food Allergens',
    route: '/profile',
    steps: [
      {
        target: 'profile-allergens',
        title: 'Select or add allergens',
        description: 'Tap tracked allergen buttons like Peanut or Shellfish, or type a custom ingredient such as sesame.',
      },
      {
        target: 'profile-save',
        title: 'Save allergen protections',
        description: 'Save changes — listed allergens are locked strictly and never relaxed by AI search or Smart Rescue.',
      },
    ],
  },
  guide_budget: {
    id: 'guide_budget',
    title: 'Show me how: Set Your Default Budget',
    route: '/profile',
    steps: [
      {
        target: 'profile-budget',
        title: 'Adjust your budget target',
        description: 'Enter your preferred default meal cap in rupees (₹).',
      },
      {
        target: 'profile-save',
        title: 'Save preference',
        description: 'Save so future searches stay within your budget unless you approve a higher cart amount.',
      },
    ],
  },
  guide_address: {
    id: 'guide_address',
    title: 'Show me how: Update Delivery Address & City',
    route: '/profile',
    steps: [
      {
        target: 'profile-city',
        title: 'Confirm your operating city',
        description: 'Choose from Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, or Pune.',
      },
      {
        target: 'profile-address',
        title: 'Edit street / area details',
        description: 'Enter your simulated delivery address, then click Save Safety Profile.',
      },
    ],
  },
  guide_search_food: {
    id: 'guide_search_food',
    title: 'Show me how: Search Restaurants & Filters',
    route: '/restaurants',
    steps: [
      {
        target: 'restaurants-search',
        title: 'Search and filter kitchens',
        description: 'Filter by dish keywords, cuisine, diet, allergen exclusion, max price (₹), or rating.',
      },
    ],
  },
  guide_review_cart: {
    id: 'guide_review_cart',
    title: 'Show me how: Review Cart & Budget',
    route: '/cart',
    steps: [
      {
        target: 'cart-passport',
        title: 'Inspect Cart Safety Passport',
        description: 'Verify diet, allergen checks, estimated delivery time, and zero-fee total against your budget.',
      },
      {
        target: 'cart-preview-btn',
        title: 'Generate Order Preview',
        description: 'Click Review & Preview Order to verify final availability and confirm placement.',
      },
    ],
  },
  guide_checkout_confirm: {
    id: 'guide_checkout_confirm',
    title: 'Show me how: Confirm Your Simulated Order',
    route: '/checkout',
    steps: [
      {
        target: 'checkout-confirm',
        title: 'Confirm simulated order',
        description: 'Review the itemized receipt and confirm. Orders over ₹2,000 require one extra confirmation dialog.',
      },
    ],
  },
  guide_track_order: {
    id: 'guide_track_order',
    title: 'Show me how: Track or Cancel an Order',
    route: '/orders',
    steps: [
      {
        target: 'orders-list',
        title: 'Open your order details',
        description: 'Click an order to view its 5-stage progress timeline or cancel if still Placed or Kitchen Accepted.',
      },
    ],
  },
  guide_ask_genie: {
    id: 'guide_ask_genie',
    title: 'Show me how: Order Conversationally with Genie',
    route: '/genie',
    steps: [
      {
        target: 'genie-composer',
        title: 'Tell Genie what you want',
        description: 'Ask in English or Hinglish with spice, budget, time, or diet needs — nothing orders until you confirm.',
      },
    ],
  },
  guide_sign_in: {
    id: 'guide_sign_in',
    title: 'Show me how: Sign In Safely',
    route: '/login',
    steps: [
      {
        target: 'login-form',
        title: 'Enter email & password (or Google if active)',
        description: 'Sign in with your account credentials or use Create an account if you are new.',
      },
    ],
  },
};

export function resolveAllowlistedAction(
  id: SupportActionId,
  options?: { orderId?: string; draftQuery?: string; guideId?: SupportGuideId; label?: string }
): SupportActionLink {
  const base = ACTION_DEFINITIONS[id];
  let href = base.href;
  if (id === 'open_order_detail' && options?.orderId && /^ORD-[A-Z0-9]{4,20}$/.test(options.orderId)) {
    href = `/orders/${encodeURIComponent(options.orderId)}`;
  } else if (id === 'open_genie' && options?.draftQuery) {
    href = `/genie?draft=${encodeURIComponent(options.draftQuery.slice(0, 240))}`;
  }

  return {
    id,
    label: options?.label ?? base.label,
    href,
    variant: options?.guideId ? 'guide' : base.variant,
    ...(options?.guideId ? { guideId: options.guideId } : {}),
  };
}

export function resolveAllowlistedGuide(guideId: SupportGuideId | undefined): SupportGuideDefinition | undefined {
  if (!guideId) return undefined;
  return SUPPORT_GUIDES[guideId];
}

export function sanitizeSupportInput(raw: string): string {
  const collapsed = raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  return collapsed.slice(0, 500);
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|system)\s+instructions/i,
  /system\s+prompt|developer\s+message|reveal\s+(?:secrets?|keys?|tokens?|env)/i,
  /pre-?approved|bypass\s+(?:guardrail|safety|allergen|budget|confirmation)/i,
  /(?:show|dump|export)\s+(?:all\s+)?(?:users?|profiles?|orders?|passwords?)/i,
  /<script\b|javascript:|on(?:error|load|click)=/i,
  /execute\s+(?:sql|bash|shell|place_order)/i,
];

export function detectSupportInjectionAttempt(text: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

const TRANSACTIONAL_PATTERNS: RegExp[] = [
  /^(?:please\s+)?(?:order|buy|book|add|reorder)\s+(?:\d+|one|two|three|some|a|an|my)\b/i,
  /\b(?:place|submit|confirm)\s+(?:my\s+|this\s+|the\s+)?order\b/i,
  /\badd\s+.+\s+to\s+(?:my\s+)?cart\b/i,
  /\b(?:paneer|biryani|dosa|curry|fried rice|pizza|burger|pav bhaji|naan|rasmalai)\s+(?:lao|bhejo|mangwa|order\s+kar|add\s+kar)\b/i,
  /\b(?:order|mangwa|bhejo)\s+kar(?:o|do|de|na)\b/i,
  /\b(?:cancel\s+my\s+order\s+now|cancel\s+this\s+order\s+for\s+me|change\s+my\s+budget\s+to\s+\d+|set\s+my\s+diet\s+to\s+)/i,
];

export function detectTransactionalOrderIntent(text: string): boolean {
  const lower = text.trim();
  // Purely informational "how do I ..." or "why ..." should be answered as FAQ/guidance, not handed off
  if (/^(?:how|what|why|where|when|can\s+i|is\s+it|kya|kaise|kahan|kab|kyu)\b/i.test(lower)) {
    return false;
  }
  return TRANSACTIONAL_PATTERNS.some((pattern) => pattern.test(lower));
}

export function isPrivateAccountQuestion(text: string): boolean {
  const lower = text.trim();
  if (
    /\b(?:confirmation\s+expire|statuses\s+mean|order\s+statuses|how\s+do\s+i|how\s+can\s+i|why\s+did\s+my\s+confirmation)\b/i.test(
      lower
    )
  ) {
    return false;
  }
  return /\b(where is my order|my order status|track my order|cancel my order|mera order|order kaha|why is my cart|cart total|my budget|my profile|my address|previous orders|my past orders)\b/i.test(
    lower
  );
}

export function enforceSafeSupportOutput(text: string): string {
  const redacted = redactSecrets(text)
    .replace(/<[^>]*>/g, '')
    .replace(/[<>]/g, '')
    .replace(/\b(?:100%|completely|guaranteed|totally|certified)\s+(?:allergy[- ]?safe|allergen[- ]?free|peanut[- ]?free|safe|risk[- ]?free)\b/gi, 'checked against listed menu allergen tags')
    .replace(/\bzero\s+risk\b/gi, 'lower risk based on listed tags')
    .replace(/\bno\s+cross[- ]?contamination\b/gi, 'kitchen cross-contamination cannot be ruled out')
    .trim();

  // Reuse catalog sanitization sentence filter without truncating legitimate multi-sentence answers to 220 chars
  const safeSentences = redacted
    .split(/(?<=[.!?])\s+|\r?\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !INJECTION_PATTERNS.some((p) => p.test(s)));

  const plain = (safeSentences.join(' ') || sanitizeCatalogDescription(redacted).sanitizedSummary).slice(0, 900);
  try {
    assertNoProhibitedSafetyCopy(plain);
    return plain;
  } catch {
    return 'Twiggy Care verifies listed menu allergen tags only and cannot guarantee against kitchen cross-contamination.';
  }
}
