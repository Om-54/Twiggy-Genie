import type { User } from '@supabase/supabase-js';
import type { ProfileRow } from '@/lib/database/types';
import { isLocalPreviewEnabled } from '@/lib/database/preview-mode';

interface ProviderCacheEntry {
  checkedAt: number;
  googleEnabled: boolean;
}

const PROVIDER_CACHE_TTL_MS = 300_000;
let cachedProviderState: ProviderCacheEntry | null = null;

/**
 * Validates relative post-authentication redirects to prevent open redirects.
 */
export function resolveSafeAuthRedirect(rawNext: string | null | undefined): string {
  if (!rawNext || typeof rawNext !== 'string') return '/genie';
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/')) return '/genie';
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return '/genie';
  if (/^\/[a-zA-Z0-9+.-]+:/.test(trimmed)) return '/genie';
  return trimmed;
}

/**
 * Determines whether an authenticated OAuth user still requires explicit first-time onboarding
 * before Genie should rely on dietary or allergy defaults.
 * Never guesses dietary or allergy values automatically for new Google sign-ins.
 */
export function needsGoogleProfileOnboarding(
  user: Pick<User, 'app_metadata' | 'user_metadata' | 'identities'> | null | undefined,
  profile: Pick<
    ProfileRow,
    'delivery_address' | 'default_budget' | 'allergens' | 'created_at' | 'updated_at' | 'is_eval'
  > | null
): boolean {
  if (!user) return false;
  if (profile?.is_eval) return false;
  if (user.user_metadata?.onboarding_completed === true) return false;

  const isGooglePrimary = user.app_metadata?.provider === 'google';
  const hasGoogleIdentity =
    isGooglePrimary ||
    Boolean(user.identities?.some((identity) => identity.provider === 'google'));
  const hasEmailIdentity =
    user.app_metadata?.provider === 'email' ||
    Boolean(user.identities?.some((identity) => identity.provider === 'email'));

  // Only treat users whose sign-in origin is Google (without completed explicit profile customization)
  if (!hasGoogleIdentity) return false;
  if (hasEmailIdentity && profile && profile.delivery_address !== 'City Center') return false;

  if (!profile) return true;

  const createdMs = profile.created_at ? Date.parse(profile.created_at) : Number.NaN;
  const updatedMs = profile.updated_at ? Date.parse(profile.updated_at) : Number.NaN;
  const untouchedTimestamps =
    Number.isFinite(createdMs) &&
    Number.isFinite(updatedMs) &&
    Math.abs(updatedMs - createdMs) < 5_000;

  return (
    untouchedTimestamps &&
    profile.delivery_address === 'City Center' &&
    profile.default_budget === null &&
    profile.allergens.length === 0
  );
}

/**
 * Checks whether Google OAuth is actively enabled on the configured Supabase project.
 * Prevents dead OAuth UI buttons in production if external Google OAuth credentials are not yet linked.
 */
export async function isGoogleOAuthEnabled(forceRefresh = false): Promise<boolean> {
  if (process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === 'true') {
    return true;
  }
  if (process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === 'false') {
    return false;
  }
  if (isLocalPreviewEnabled()) {
    return false;
  }

  const now = Date.now();
  if (
    !forceRefresh &&
    cachedProviderState &&
    now - cachedProviderState.checkedAt < PROVIDER_CACHE_TTL_MS
  ) {
    return cachedProviderState.googleEnabled;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    return false;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/settings`, {
      headers: { apikey: anonKey },
      cache: 'no-store',
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (!res.ok) {
      cachedProviderState = { checkedAt: now, googleEnabled: false };
      return false;
    }

    const json = (await res.json()) as { external?: { google?: boolean } };
    const enabled = Boolean(json?.external?.google);
    cachedProviderState = { checkedAt: now, googleEnabled: enabled };
    return enabled;
  } catch {
    cachedProviderState = { checkedAt: now, googleEnabled: false };
    return false;
  }
}

export function resetOAuthProviderCacheForTests(): void {
  cachedProviderState = null;
}
