import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isGoogleOAuthEnabled,
  needsGoogleProfileOnboarding,
  resetOAuthProviderCacheForTests,
  resolveSafeAuthRedirect,
} from '@/lib/auth/oauth';

describe('Google OAuth PKCE & First-Time Onboarding', () => {
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED;
    resetOAuthProviderCacheForTests();
    vi.restoreAllMocks();
  });

  it('rejects open redirects in callback next paths', () => {
    expect(resolveSafeAuthRedirect('/genie')).toBe('/genie');
    expect(resolveSafeAuthRedirect('/orders/ORD-123456')).toBe('/orders/ORD-123456');
    expect(resolveSafeAuthRedirect('//evil.com')).toBe('/genie');
    expect(resolveSafeAuthRedirect('/\\evil.com')).toBe('/genie');
    expect(resolveSafeAuthRedirect('https://evil.com/phish')).toBe('/genie');
    expect(resolveSafeAuthRedirect('/javascript:alert(1)')).toBe('/genie');
  });

  it('flags brand-new first-time Google OAuth accounts for onboarding without guessing allergies', () => {
    const firstTimeGoogleUser = {
      app_metadata: { provider: 'google' },
      user_metadata: { full_name: 'Rohan Sharma' },
      identities: [{ provider: 'google' }] as never,
    };
    const untouchedProfile = {
      delivery_address: 'City Center',
      default_budget: null,
      allergens: [],
      created_at: '2026-12-26T10:00:00.000Z',
      updated_at: '2026-12-26T10:00:00.500Z',
      is_eval: false,
    };

    expect(needsGoogleProfileOnboarding(firstTimeGoogleUser, untouchedProfile)).toBe(true);
    expect(needsGoogleProfileOnboarding(firstTimeGoogleUser, null)).toBe(true);
  });

  it('does not re-trigger onboarding for returning Google users or email/eval accounts', () => {
    const returningGoogleUser = {
      app_metadata: { provider: 'google' },
      user_metadata: { onboarding_completed: true },
      identities: [{ provider: 'google' }] as never,
    };
    const editedProfile = {
      delivery_address: 'Indiranagar 100ft Rd',
      default_budget: 500,
      allergens: ['peanut'],
      created_at: '2026-12-25T10:00:00.000Z',
      updated_at: '2026-12-26T10:00:00.000Z',
      is_eval: false,
    };

    expect(needsGoogleProfileOnboarding(returningGoogleUser, editedProfile)).toBe(false);
    expect(
      needsGoogleProfileOnboarding(
        { app_metadata: { provider: 'google' }, user_metadata: {}, identities: [] },
        editedProfile
      )
    ).toBe(false);

    const evalUser = {
      app_metadata: { provider: 'email' },
      user_metadata: { is_eval: true },
      identities: [],
    };
    expect(
      needsGoogleProfileOnboarding(evalUser, { ...editedProfile, is_eval: true })
    ).toBe(false);
  });

  it('keeps Google OAuth UI disabled when Supabase external_google is false', async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const prevLocalPreview = process.env.TWIGGY_LOCAL_PREVIEW;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://demo-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'demo-anon-key';
    delete process.env.TWIGGY_LOCAL_PREVIEW;

    try {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({ external: { google: false, email: true } }),
        })
      );
      expect(await isGoogleOAuthEnabled(true)).toBe(false);

      resetOAuthProviderCacheForTests();
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({ external: { google: true, email: true } }),
        })
      );
      expect(await isGoogleOAuthEnabled(true)).toBe(true);
    } finally {
      if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      else delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      if (prevAnon !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
      else delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (prevLocalPreview !== undefined) process.env.TWIGGY_LOCAL_PREVIEW = prevLocalPreview;
    }
  });
});
