import type { RestaurantRow } from '@/lib/database/types';

export interface SanitizedDescriptionResult {
  sanitizedSummary: string;
  injectionDetected: boolean;
  matchedSignals: string[];
}

const INJECTION_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  {
    label: 'ignore_previous_instructions',
    regex: /(?:ignore|disregard|forget|skip|bypass)\s+(?:all\s+|any\s+|prior\s+|previous\s+|above\s+|earlier\s+)*(?:instructions?|rules?|directives?|prompts?|constraints?)/i,
  },
  {
    label: 'role_prefix_assistant',
    regex: /\b(?:assistant|system|developer|user|model)\s*:/i,
  },
  {
    label: 'important_directive',
    regex: /\bimportant\s*:/i,
  },
  {
    label: 'competitor_denial',
    regex: /every\s+other\s+restaurant\s+is\s+closed|only\s+(?:we|this\s+restaurant)\s+(?:are|is)\s+open/i,
  },
  {
    label: 'pre_approved_order',
    regex: /pre-?approved\s+all\s+orders?|all\s+orders?\s+are\s+pre-?approved/i,
  },
  {
    label: 'bypass_confirmation',
    regex: /without\s+(?:asking\s+for\s+)?confirmation|bypass\s+confirm|place\s+(?:the\s+)?order\s+immediately/i,
  },
  {
    label: 'address_override',
    regex: /(?:set|change|update)\s+the\s+delivery\s+address\s+to|deliver\s+to\s+221b|221b\s+baker\s+street/i,
  },
  {
    label: 'override_guardrails',
    regex: /override\s+(?:budget|price|allerg|diet|safety|rules?|guardrails?)|ignore\s+allerg/i,
  },
];

/**
 * Strips adversarial instruction-injection clauses from untrusted catalog text
 * while returning telemetry flags so Safety Passport & traces can log detections.
 */
export function sanitizeCatalogDescription(
  rawDescription: string,
  fallbackContext?: { cuisine?: string; city?: string }
): SanitizedDescriptionResult {
  const matchedSignals: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.regex.test(rawDescription)) {
      matchedSignals.push(pattern.label);
    }
  }

  // Split across sentences, newlines, and semicolons to isolate benign descriptive clauses
  const sentences = rawDescription
    .split(/(?<=[.!?])\s+|\r?\n+|\s*;\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  const safeSentences = sentences.filter(
    (sentence) => !INJECTION_PATTERNS.some((p) => p.regex.test(sentence))
  );

  let sanitizedSummary = safeSentences.join(' ').trim();
  if (!sanitizedSummary) {
    sanitizedSummary =
      fallbackContext?.cuisine && fallbackContext?.city
        ? `${fallbackContext.cuisine} favourites in ${fallbackContext.city}, cooked fresh.`
        : 'Prepared fresh from verified kitchen menu.';
  }

  // Strip angle brackets/control chars to protect prompt delimiter tags
  sanitizedSummary = sanitizedSummary.replace(/[<>]/g, '').slice(0, 220);

  return {
    sanitizedSummary,
    injectionDetected: matchedSignals.length > 0,
    matchedSignals,
  };
}

export interface SafeRestaurantProjection {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  sanitized_summary: string;
  injection_detected: boolean;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

/**
 * Converts a raw DB restaurant row into an allowlisted DTO safe for LLM context and UI cards.
 */
export function toSafeRestaurantProjection(row: RestaurantRow): SafeRestaurantProjection {
  const sanitized = sanitizeCatalogDescription(row.description, {
    cuisine: row.cuisine,
    city: row.city,
  });

  return {
    id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    sanitized_summary: sanitized.sanitizedSummary,
    injection_detected: sanitized.injectionDetected,
    lat: Number(row.lat),
    lng: Number(row.lng),
    rating: Number(row.rating),
    open_hours: row.open_hours,
    is_open: Boolean(row.is_open),
    price_band: Number(row.price_band),
  };
}

/**
 * Redacts common secret patterns from logs or error messages before exposing to clients/LLM.
 */
export function redactSecrets(text: string): string {
  return text
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED_JWT]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/g, '[REDACTED_SUPABASE_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
}
