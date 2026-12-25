import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import {
  createLocalPreviewSupabaseClient,
  LOCAL_SESSION_COOKIE_NAME,
  verifyLocalAccessToken,
} from './local-preview-store';
import { isLocalPreviewEnabled } from './preview-mode';

export function hasPrivilegedDbAccess(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) || isLocalPreviewEnabled();
}

function getSupabasePublicEnv(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables.'
    );
  }
  return { url, anonKey };
}

export async function createSupabaseCookieServerClient(): Promise<SupabaseClient> {
  if (isLocalPreviewEnabled()) {
    const cookieStore = await cookies();
    const tok = cookieStore.get(LOCAL_SESSION_COOKIE_NAME)?.value ?? '';
    const claims = tok ? verifyLocalAccessToken(tok) : null;
    return createLocalPreviewSupabaseClient('authenticated', claims?.userId ?? null, tok);
  }

  const { url, anonKey } = getSupabasePublicEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot mutate cookies directly; proxy.ts handles cookie refresh.
        }
      },
    },
  });
}

export function createSupabaseBearerClient(accessToken: string): SupabaseClient {
  if (isLocalPreviewEnabled()) {
    const claims = verifyLocalAccessToken(accessToken);
    return createLocalPreviewSupabaseClient(
      'authenticated',
      claims?.userId ?? null,
      accessToken
    );
  }

  const { url, anonKey } = getSupabasePublicEnv();
  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

export function createSupabaseAnonClient(): SupabaseClient {
  if (isLocalPreviewEnabled()) {
    return createLocalPreviewSupabaseClient('anon');
  }

  const { url, anonKey } = getSupabasePublicEnv();
  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

export function createSupabaseAdminClient(): SupabaseClient {
  if (isLocalPreviewEnabled()) {
    return createLocalPreviewSupabaseClient('service_role');
  }

  const { url } = getSupabasePublicEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY server environment variable.');
  }
  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
