import { NextResponse } from 'next/server';
import { LOCAL_SESSION_COOKIE_NAME } from '@/lib/database/local-preview-store';
import { isLocalPreviewEnabled } from '@/lib/database/preview-mode';
import { createSupabaseCookieServerClient } from '@/lib/database/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    if (!isLocalPreviewEnabled()) {
      const supabase = await createSupabaseCookieServerClient();
      await supabase.auth.signOut();
    }
  } catch {
    // Proceed cleanly to expire cookies even if session already expired
  }

  const res = NextResponse.json(
    { ok: true },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    }
  );

  if (isLocalPreviewEnabled()) {
    res.cookies.set(LOCAL_SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  }

  return res;
}
