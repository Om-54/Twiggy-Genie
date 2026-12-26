import { NextResponse } from 'next/server';
import { needsGoogleProfileOnboarding, resolveSafeAuthRedirect } from '@/lib/auth/oauth';
import { createSupabaseCookieServerClient } from '@/lib/database/supabase';
import type { ProfileRow } from '@/lib/database/types';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const oauthError = searchParams.get('error');
  const oauthErrorDescription = searchParams.get('error_description');
  const safeNext = resolveSafeAuthRedirect(searchParams.get('next'));

  if (oauthError) {
    const codeKey =
      oauthError === 'access_denied' ? 'oauth_cancelled' : 'oauth_provider_error';
    const target = new URL('/login', origin);
    target.searchParams.set('error', codeKey);
    if (oauthErrorDescription) {
      target.searchParams.set('message', oauthErrorDescription.slice(0, 180));
    }
    target.searchParams.set('next', safeNext);
    return NextResponse.redirect(target.toString());
  }

  if (!code) {
    const target = new URL('/login', origin);
    target.searchParams.set('error', 'oauth_invalid_callback');
    target.searchParams.set('next', safeNext);
    return NextResponse.redirect(target.toString());
  }

  try {
    const supabase = await createSupabaseCookieServerClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error || !data?.user) {
      const target = new URL('/login', origin);
      target.searchParams.set('error', 'oauth_exchange_failed');
      target.searchParams.set('next', safeNext);
      return NextResponse.redirect(target.toString());
    }

    const { data: profileData } = await supabase
      .from('profiles')
      .select('delivery_address, default_budget, allergens, created_at, updated_at, is_eval')
      .eq('user_id', data.user.id)
      .maybeSingle();

    const profile = (profileData as ProfileRow | null) ?? null;

    if (needsGoogleProfileOnboarding(data.user, profile)) {
      const onboardingUrl = new URL('/profile', origin);
      onboardingUrl.searchParams.set('onboarding', '1');
      onboardingUrl.searchParams.set('next', safeNext);
      return NextResponse.redirect(onboardingUrl.toString());
    }

    return NextResponse.redirect(`${origin}${safeNext}`);
  } catch {
    const target = new URL('/login', origin);
    target.searchParams.set('error', 'oauth_exchange_failed');
    target.searchParams.set('next', safeNext);
    return NextResponse.redirect(target.toString());
  }
}
