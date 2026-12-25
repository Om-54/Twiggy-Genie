import { NextResponse } from 'next/server';
import { createSupabaseCookieServerClient } from '@/lib/database/supabase';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/genie';

  if (code) {
    const supabase = await createSupabaseCookieServerClient();
    await supabase.auth.exchangeCodeForSession(code);
  }

  const safeNext =
    next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/genie';
  return NextResponse.redirect(`${origin}${safeNext}`);
}
