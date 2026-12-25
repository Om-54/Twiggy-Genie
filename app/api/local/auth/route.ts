import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { CitySchema, DietSchema } from '@/lib/commerce/validation';
import {
  createLocalAccessToken,
  findLocalUserById,
  LOCAL_DEMO_USER,
  LOCAL_SESSION_COOKIE_NAME,
  signInLocalUser,
  signUpLocalUser,
  verifyLocalAccessToken,
} from '@/lib/database/local-preview-store';
import { isLocalPreviewEnabled } from '@/lib/database/preview-mode';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LocalAuthPostSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('demo') }),
  z.object({
    mode: z.literal('login'),
    email: z.string().trim().email(),
    password: z.string().min(1),
  }),
  z.object({
    mode: z.literal('signup'),
    name: z.string().trim().min(1).max(120).optional(),
    email: z.string().trim().email(),
    password: z.string().min(6).max(200),
    city: CitySchema.default('Bengaluru'),
    diet: DietSchema.default('veg'),
    allergens: z.array(z.string().trim().min(1)).max(25).default([]),
    default_budget: z.number().int().positive().max(100000).nullable().optional(),
  }),
]);

function attachLocalSessionCookie(response: NextResponse, token: string): NextResponse {
  response.cookies.set(LOCAL_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
  return response;
}

export async function GET() {
  if (!isLocalPreviewEnabled()) {
    return NextResponse.json({ ok: false, message: 'Not available.' }, { status: 404 });
  }

  const cookieStore = await cookies();
  const tok = cookieStore.get(LOCAL_SESSION_COOKIE_NAME)?.value ?? '';
  const claims = tok ? verifyLocalAccessToken(tok) : null;
  const userRecord = claims ? findLocalUserById(claims.userId) : null;

  return NextResponse.json({
    ok: true,
    localPreview: true,
    user: userRecord
      ? {
          id: userRecord.id,
          email: userRecord.email,
          user_metadata: userRecord.user_metadata,
        }
      : null,
    demoProfile: {
      name: LOCAL_DEMO_USER.name,
      email: LOCAL_DEMO_USER.email,
      city: LOCAL_DEMO_USER.city,
      diet: LOCAL_DEMO_USER.diet,
      allergens: LOCAL_DEMO_USER.allergens,
      default_budget: LOCAL_DEMO_USER.default_budget,
    },
  });
}

export async function POST(request: Request) {
  if (!isLocalPreviewEnabled()) {
    return NextResponse.json({ ok: false, message: 'Not available.' }, { status: 404 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = LocalAuthPostSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: 'Invalid local authentication request.' },
      { status: 400 }
    );
  }

  const body = parsed.data;
  if (body.mode === 'demo') {
    const existing = findLocalUserById(LOCAL_DEMO_USER.id);
    if (!existing) {
      return NextResponse.json({ ok: false, message: 'Demo user unavailable.' }, { status: 500 });
    }
    const token = createLocalAccessToken(existing.id, existing.email, 60 * 60 * 12);
    return attachLocalSessionCookie(
      NextResponse.json({
        ok: true,
        user: { id: existing.id, email: existing.email },
      }),
      token
    );
  }

  if (body.mode === 'login') {
    const result = signInLocalUser(body.email, body.password);
    if ('error' in result) {
      return NextResponse.json({ ok: false, message: result.error }, { status: 401 });
    }
    return attachLocalSessionCookie(
      NextResponse.json({
        ok: true,
        user: { id: result.user.id, email: result.user.email },
      }),
      result.token
    );
  }

  const signupRes = signUpLocalUser({
    email: body.email,
    password: body.password,
    name: body.name,
    city: body.city,
    diet: body.diet,
    allergens: body.allergens,
    default_budget: body.default_budget ?? null,
    is_eval: false,
  });

  if ('error' in signupRes) {
    return NextResponse.json({ ok: false, message: signupRes.error }, { status: 400 });
  }

  return attachLocalSessionCookie(
    NextResponse.json({
      ok: true,
      user: { id: signupRes.user.id, email: signupRes.user.email },
    }),
    signupRes.token
  );
}

export async function DELETE() {
  if (!isLocalPreviewEnabled()) {
    return NextResponse.json({ ok: false, message: 'Not available.' }, { status: 404 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(LOCAL_SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return response;
}
