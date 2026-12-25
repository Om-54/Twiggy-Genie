import type { SupabaseClient, User } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import {
  createLocalPreviewSupabaseClient,
  findLocalUserById,
  LOCAL_SESSION_COOKIE_NAME,
  toSupabaseUser,
  verifyLocalAccessToken,
} from '@/lib/database/local-preview-store';
import { isLocalPreviewEnabled } from '@/lib/database/preview-mode';
import {
  createSupabaseBearerClient,
  createSupabaseCookieServerClient,
} from '@/lib/database/supabase';
import { CommerceError } from '@/lib/guardrails/errors';

export interface AuthContext {
  user: User;
  accessToken: string;
  supabase: SupabaseClient;
  mode: 'bearer' | 'cookie';
}

export function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) return null;
  const trimmed = authorizationHeader.trim();
  const match = /^Bearer\s+(.+)$/i.exec(trimmed);
  if (!match || !match[1]) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

/**
 * Strict Bearer-only authentication for /mcp endpoint.
 * Never accepts cookie sessions.
 */
export async function resolveStrictBearerAuth(request: Request): Promise<AuthContext> {
  const authHeader = request.headers.get('authorization');
  const token = extractBearerToken(authHeader);
  if (!token) {
    throw new CommerceError('AUTH_REQUIRED', 'Missing or malformed Authorization: Bearer token.', 401);
  }

  if (isLocalPreviewEnabled()) {
    const claims = verifyLocalAccessToken(token);
    const record = claims ? findLocalUserById(claims.userId) : null;
    if (!record) {
      throw new CommerceError('AUTH_REQUIRED', 'Invalid or expired bearer token.', 401);
    }
    return {
      user: toSupabaseUser(record),
      accessToken: token,
      supabase: createLocalPreviewSupabaseClient('authenticated', record.id, token),
      mode: 'bearer',
    };
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new CommerceError('AUTH_REQUIRED', 'Authentication service unavailable.', 401);
  }

  const supabase = createSupabaseBearerClient(token);
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(token);

  if (error || !user) {
    throw new CommerceError('AUTH_REQUIRED', 'Invalid or expired bearer token.', 401);
  }

  return {
    user,
    accessToken: token,
    supabase,
    mode: 'bearer',
  };
}

/**
 * Dual authentication for Next.js API routes (/api/*):
 * - If Authorization header is present, enforces strict Bearer verification (no cookie fallback).
 * - Otherwise verifies SSR cookie session via supabase.auth.getUser().
 */
export async function resolveRequestAuth(request: Request): Promise<AuthContext> {
  const authHeader = request.headers.get('authorization');
  if (authHeader !== null) {
    return resolveStrictBearerAuth(request);
  }

  if (isLocalPreviewEnabled()) {
    const cookieStore = await cookies();
    const token = cookieStore.get(LOCAL_SESSION_COOKIE_NAME)?.value ?? '';
    const claims = token ? verifyLocalAccessToken(token) : null;
    const record = claims ? findLocalUserById(claims.userId) : null;
    if (!record) {
      throw new CommerceError('AUTH_REQUIRED', 'Authentication required.', 401);
    }
    return {
      user: toSupabaseUser(record),
      accessToken: token,
      supabase: createLocalPreviewSupabaseClient('authenticated', record.id, token),
      mode: 'cookie',
    };
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new CommerceError('AUTH_REQUIRED', 'Authentication required.', 401);
  }

  const supabase = await createSupabaseCookieServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new CommerceError('AUTH_REQUIRED', 'Authentication required.', 401);
  }

  // Only read access_token after getUser() succeeded on the auth server.
  const {
    data: { session },
  } = await supabase.auth.getSession();

  return {
    user,
    accessToken: session?.access_token ?? '',
    supabase,
    mode: 'cookie',
  };
}

/**
 * Optional auth resolver for public endpoints (catalog search/menu) that personalize
 * Safety Passport checks when authenticated while remaining accessible anonymously.
 */
export async function resolveOptionalRequestAuth(request: Request): Promise<AuthContext | null> {
  const authHeader = request.headers.get('authorization');
  if (authHeader !== null) {
    return resolveStrictBearerAuth(request);
  }

  if (isLocalPreviewEnabled()) {
    const cookieStore = await cookies();
    const token = cookieStore.get(LOCAL_SESSION_COOKIE_NAME)?.value ?? '';
    const claims = token ? verifyLocalAccessToken(token) : null;
    const record = claims ? findLocalUserById(claims.userId) : null;
    if (!record) return null;
    return {
      user: toSupabaseUser(record),
      accessToken: token,
      supabase: createLocalPreviewSupabaseClient('authenticated', record.id, token),
      mode: 'cookie',
    };
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return null;
  }

  const supabase = await createSupabaseCookieServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  return {
    user,
    accessToken: session?.access_token ?? '',
    supabase,
    mode: 'cookie',
  };
}
