import type { SupportActionId, SupportCategory, SupportGuideId } from './types';

export interface KnowledgeBaseEntry {
  id: string;
  category: SupportCategory;
  title: string;
  keywords: string[];
  answer: string;
  actionIds: SupportActionId[];
  guideId?: SupportGuideId;
  followUps: string[];
}

export const SUPPORT_KNOWLEDGE_BASE: KnowledgeBaseEntry[] = [
  // CATEGORY A — FOOD AND ORDERING
  {
    id: 'kb-first-order',
    category: 'A',
    title: 'How to place your first order',
    keywords: ['first order', 'how do i order', 'place order', 'start ordering', 'new order', 'get started'],
    answer:
      'Pick your city on Kitchens or tell Genie what you want in plain English or Hinglish. Add dishes to your cart, review the Safety Passport summary, preview your order, and confirm to place a simulated order.',
    actionIds: ['open_genie', 'open_restaurants'],
    guideId: 'guide_ask_genie',
    followUps: ['How do I filter vegetarian food?', 'Is this a real payment?'],
  },
  {
    id: 'kb-search-restaurant',
    category: 'A',
    title: 'Searching restaurants and cuisines',
    keywords: ['search restaurant', 'find kitchen', 'find food', 'search dish', 'filter kitchen', 'cuisine'],
    answer:
      'Open Explore Kitchens to search by dish name, kitchen name, cuisine, diet, allergen exclusion, rating, or price ceiling. You can also ask Genie directly for what matches your taste and budget.',
    actionIds: ['open_restaurants', 'open_genie'],
    guideId: 'guide_search_food',
    followUps: ['How does restaurant availability work?', 'Can I find food under ₹300?'],
  },
  {
    id: 'kb-multi-restaurant',
    category: 'A',
    title: 'Ordering from multiple restaurants',
    keywords: ['multiple restaurants', 'two restaurants', 'another kitchen', 'different restaurant', 'single kitchen', 'replace cart', 'at the same time'],
    answer:
      'One cart holds dishes from one restaurant at a time so delivery timing and kitchen safety stay accurate. If you add a dish from a new kitchen, we prompt you before replacing your current cart.',
    actionIds: ['open_cart', 'open_restaurants'],
    guideId: 'guide_review_cart',
    followUps: ['How do I add food to the cart?', 'Why did my cart change?'],
  },
  {
    id: 'kb-cart-qty-remove',
    category: 'A',
    title: 'Adding, updating quantity, and removing items',
    keywords: ['add to cart', 'add food', 'increase quantity', 'decrease quantity', 'remove item', 'delete item', 'undo remove', 'swap dish'],
    answer:
      'Click + Add on any safe dish in a kitchen menu or inside Genie recommendation cards. In Cart, use + or - to change quantity (subject to your budget cap) or Remove with a 4-second Undo toast to restore.',
    actionIds: ['open_cart', 'open_restaurants'],
    guideId: 'guide_review_cart',
    followUps: ['Why is my cart above my budget?', 'How do I place my first order?'],
  },
  {
    id: 'kb-under-300',
    category: 'A',
    title: 'Finding food under ₹300 or vegetarian dishes',
    keywords: ['under 300', 'budget 300', 'cheap food', 'vegetarian food', 'veg food', 'find veg'],
    answer:
      'Ask Genie directly (for example: "spicy vegetarian food under ₹300 within 30 minutes") or set Dietary Preference and Max ₹ on Explore Kitchens. Both screens apply exact dataset prices with zero hidden fees.',
    actionIds: ['open_genie', 'open_restaurants'],
    guideId: 'guide_search_food',
    followUps: ['Are there additional delivery charges?', 'How does Smart Rescue work?'],
  },
  {
    id: 'kb-kitchen-availability',
    category: 'A',
    title: 'Restaurant availability (open vs closed)',
    keywords: ['restaurant availability', 'closed kitchen', 'is open', 'kitchen closed', 'closed restaurant'],
    answer:
      'Currently closed kitchens stay visible in search when you include closed places, but backend safety checks block ordering from any closed kitchen automatically until it opens.',
    actionIds: ['open_restaurants'],
    guideId: 'guide_search_food',
    followUps: ['How do I find compatible alternatives?'],
  },

  // CATEGORY B — ORDERS AND DELIVERY
  {
    id: 'kb-track-order',
    category: 'B',
    title: 'Finding and tracking your order status & ETA',
    keywords: ['where is my order', 'order status', 'track order', 'when will my order arrive', 'estimated arrival', 'delivery eta', 'delivery time', 'delayed', 'why is order delayed'],
    answer:
      'Open Orders to view all simulated orders and open live tracking. Delivery time is estimated as dish prep minutes plus urban distance travel time (~25 km/h) plus a 2-minute dispatch buffer, and stages progress via persistent timestamps.',
    actionIds: ['open_orders'],
    guideId: 'guide_track_order',
    followUps: ['What do the order statuses mean?', 'How do I cancel my order?'],
  },
  {
    id: 'kb-cancel-modify',
    category: 'B',
    title: 'Cancelling or modifying an order',
    keywords: ['cancel order', 'modify order', 'edit order', 'change order after', 'confirmed order', 'change delivery address after'],
    answer:
      'Simulated orders can be cancelled on the order tracking page while in Order Placed or Kitchen Accepted stages. Once Preparing starts, cancellation is blocked; to change items or address before dispatch, cancel if still eligible and place a new cart.',
    actionIds: ['open_orders'],
    guideId: 'guide_track_order',
    followUps: ['Where can I view previous orders?', 'Will money be deducted?'],
  },
  {
    id: 'kb-order-statuses',
    category: 'B',
    title: 'Order status meanings',
    keywords: ['different order statuses', 'order statuses mean', 'statuses mean', 'when will my order arrive', 'placed', 'accepted', 'preparing', 'out for delivery', 'delivered'],
    answer:
      'Simulated orders move through five stages: Order Placed, Kitchen Accepted, Preparing Food, Out for Delivery, and Delivered (or Cancelled if stopped early). ETA equals dish prep minutes plus travel time (~25 km/h) plus 2m dispatch buffer.',
    actionIds: ['open_orders'],
    guideId: 'guide_track_order',
    followUps: ['How do I cancel my order?', 'Is this a real order?'],
  },

  // CATEGORY C — DIETARY PREFERENCES AND ALLERGENS
  {
    id: 'kb-diet-settings',
    category: 'C',
    title: 'Setting dietary preference, Jain, and Eggetarian rules',
    keywords: ['dietary preference', 'change my diet', 'set diet', 'jain friendly', 'what is jain', 'eggetarian', 'veg rule'],
    answer:
      'Open My Profile to pick Vegetarian (veg dishes only), Jain (strictly Jain-friendly veg dishes), Eggetarian (veg plus egg dishes unless Egg is excluded), or Non-Veg. Every menu, search, and cart item enforces your chosen diet automatically.',
    actionIds: ['open_profile'],
    guideId: 'guide_change_diet',
    followUps: ['How do I add a peanut allergy?', 'How does Safety Passport work?'],
  },
  {
    id: 'kb-allergens',
    category: 'C',
    title: 'Peanut and food allergen exclusions',
    keywords: ['peanut allergy', 'add allergen', 'allergic', 'allergens', 'check allergens', 'why was dish blocked', 'dish blocked', 'compatible alternatives'],
    answer:
      'Add allergens like Peanut, Tree Nut, Dairy, Gluten, Soy, Egg, or Shellfish—or custom items like sesame—on My Profile. We match against listed dish tags (including aliases such as groundnuts) and never guarantee against kitchen cross-contamination; if a dish is blocked, Smart Rescue suggests safe alternatives.',
    actionIds: ['open_profile', 'open_restaurants'],
    guideId: 'guide_add_allergens',
    followUps: ['How does Safety Passport work?', 'How does Smart Rescue work?'],
  },
  {
    id: 'kb-safety-passport',
    category: 'C',
    title: 'How Safety Passport works',
    keywords: ['safety passport', 'deterministic receipt', 'passport check', 'how does safety passport work'],
    answer:
      'Safety Passport computes a deterministic check on every dish and cart: diet compatibility, listed allergen checks ("No listed allergen match"), restaurant availability, Haversine ETA, and budget fit. Updates to your cart or profile invalidate stale passports automatically.',
    actionIds: ['open_restaurants', 'open_cart'],
    guideId: 'guide_review_cart',
    followUps: ['How does Twiggy check allergens?', 'Why is additional confirmation required?'],
  },

  // CATEGORY D — ACCOUNT AND LOGIN
  {
    id: 'kb-account-login',
    category: 'D',
    title: 'Creating an account, Google sign-in, and login troubleshooting',
    keywords: ['create account', 'sign up', 'sign in', 'login', 'google login', 'sign in with google', 'unable to sign in', 'cannot sign in', 'log out', 'logout', 'reset password', 'forgot password'],
    answer:
      'Use Create Account (/signup) with email and preferences, or Continue with Google when enabled by the server. Password reset links are not enabled for sandbox demo accounts on-site; if login fails, check credentials or create a fresh account, and sign out anytime from the top header.',
    actionIds: ['open_login', 'open_signup'],
    guideId: 'guide_sign_in',
    followUps: ['How do I edit my profile?', 'How do I change my city?'],
  },
  {
    id: 'kb-profile-edit',
    category: 'D',
    title: 'Editing profile, delivery address, and city',
    keywords: ['edit profile', 'update profile', 'update address', 'change address', 'change my city', 'delivery address'],
    answer:
      'Visit My Profile to change your operating city (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune), delivery street address, default budget, or custom coordinates. Saving automatically re-validates open cart previews.',
    actionIds: ['open_profile'],
    guideId: 'guide_address',
    followUps: ['Show me how to change my diet', 'Why did my confirmation expire?'],
  },

  // CATEGORY E — BUDGET AND CHECKOUT
  {
    id: 'kb-budget-fees',
    category: 'E',
    title: 'Cart above budget, changing budget, and zero hidden fees',
    keywords: ['above budget', 'over budget', 'exceeded budget', 'change budget', 'default budget', 'delivery charges', 'hidden fees', 'extra charges', 'will money be deducted', 'real order', 'simulated order'],
    answer:
      'If your cart exceeds your profile budget, adjust quantities or click explicit budget approval when prompted; you can also change Default Budget in My Profile. Twiggy Genie adds ₹0 hidden fees and all orders are simulated sandbox orders—no real payment is ever charged.',
    actionIds: ['open_cart', 'open_profile'],
    guideId: 'guide_budget',
    followUps: ['Why is additional confirmation required?', 'Why did my confirmation expire?'],
  },
  {
    id: 'kb-confirmation-safety',
    category: 'E',
    title: 'Confirmation expiry, cart changes, and > ₹2,000 two-stage approval',
    keywords: ['additional confirmation', 'above 2000', 'over 2000', 'second confirmation', 'confirmation expire', 'expired', 'cart changed', '409'],
    answer:
      'Order previews mint single-use signed confirmations that expire after 10 minutes or whenever you edit your cart, address, or safety profile. Orders totaling over ₹2,000 require an extra Stage-2 high-value modal to prevent accidental bulk orders.',
    actionIds: ['open_checkout', 'open_cart'],
    guideId: 'guide_checkout_confirm',
    followUps: ['Is this a real order?', 'Where is my order?'],
  },

  // CATEGORY F — AI AND PLATFORM FEATURES
  {
    id: 'kb-genie-vs-care',
    category: 'F',
    title: 'Twiggy Genie vs Twiggy Care',
    keywords: ['what is twiggy genie', 'what is twiggy care', 'difference between genie', 'what can you do'],
    answer:
      'Twiggy Genie (/genie) is our AI food-ordering assistant that searches dishes, manages your cart, and prepares verified checkouts. Twiggy Care (this widget) is your support and guidance assistant for FAQs, safety explanations, read-only order/cart lookups, and step-by-step "Show me how" navigation.',
    actionIds: ['open_genie', 'open_restaurants'],
    guideId: 'guide_ask_genie',
    followUps: ['How does Smart Rescue work?', 'Can I use voice or Hinglish?'],
  },
  {
    id: 'kb-smart-rescue',
    category: 'F',
    title: 'How Smart Rescue works',
    keywords: ['smart rescue', 'no exact match', 'impossible request', 'alternative dishes'],
    answer:
      'When no dish meets your exact budget or time target, Smart Rescue keeps your city, diet, and allergens strictly locked and presents up to three safest trade-off alternatives showing the exact ₹ or ETA difference—never changing your cart without explicit confirmation.',
    actionIds: ['open_genie', 'open_restaurants'],
    guideId: 'guide_ask_genie',
    followUps: ['How does Safety Passport work?', 'What cities are supported?'],
  },
  {
    id: 'kb-languages-voice-cities',
    category: 'F',
    title: 'Hindi, Hinglish, Voice, Cities, and AI timing/availability',
    keywords: ['hindi', 'hinglish', 'voice ordering', 'speech', 'what cities', 'cities supported', 'taking time', 'slow ai', 'ai unavailable', 'rate limit'],
    answer:
      'Twiggy operates in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune. Genie and Care understand English and Hinglish (plus Hindi text where Gemini is active) and support Web Speech voice in Chrome/Edge; live AI turns verify safety tools over the server (~7–12s) and fall back cleanly to FAQs if Gemini is unavailable.',
    actionIds: ['open_genie', 'open_restaurants'],
    followUps: ['How does Smart Rescue work?', 'The microphone is not working'],
  },

  // CATEGORY G — TECHNICAL TROUBLESHOOTING
  {
    id: 'kb-tech-troubleshooting',
    category: 'G',
    title: 'Troubleshooting cart, images, microphone, speed, sessions, and issue reporting',
    keywords: ['cart not updating', 'images not loading', 'microphone not working', 'mic not working', 'cannot find my order', 'loading slowly', 'slow', 'session expired', 'no results', 'search returned no', 'report an issue', 'bug', 'problem'],
    answer:
      'If your cart blocks an update, check the red budget or kitchen-conflict notice; if sessions expire, sign in again at /login; microphone input requires browser permission (best in Chrome/Edge). To report an issue for the hackathon review, click Report an Issue or ask me to format a private non-PII diagnostic summary you can share with organizers.',
    actionIds: ['open_login', 'open_cart', 'open_orders'],
    followUps: ['Why am I unable to sign in?', 'Where is my order?'],
  },
];

const STOP_WORDS = new Set([
  'the', 'is', 'am', 'are', 'a', 'an', 'in', 'on', 'to', 'of', 'for', 'and', 'or', 'my', 'i', 'me', 'do', 'does', 'did', 'can', 'could', 'how', 'what', 'why', 'where', 'when', 'with', 'it', 'this', 'that', 'be', 'from', 'have',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/₹/g, ' rs ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

export interface KnowledgeMatch {
  entry: KnowledgeBaseEntry;
  score: number;
}

export function searchSupportKnowledgeBase(query: string, limit = 3): KnowledgeMatch[] {
  const lower = query.toLowerCase().trim();
  const qTokens = tokenize(lower);
  const scored: KnowledgeMatch[] = [];

  for (const entry of SUPPORT_KNOWLEDGE_BASE) {
    let score = 0;
    for (const kw of entry.keywords) {
      if (lower.includes(kw)) {
        score += kw.includes(' ') ? 8 : 4;
      } else {
        const kwTokens = tokenize(kw);
        const hits = kwTokens.filter((t) => qTokens.includes(t)).length;
        if (hits > 0 && hits === kwTokens.length) {
          score += 5;
        } else {
          score += hits * 1.5;
        }
      }
    }

    const titleTokens = tokenize(entry.title);
    for (const qt of qTokens) {
      if (titleTokens.includes(qt)) score += 1.5;
    }

    if (score > 0) {
      scored.push({ entry, score });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}
