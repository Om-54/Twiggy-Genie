import { randomBytes, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  createSupabaseAdminClient,
  createSupabaseAnonClient,
} from '@/lib/database/supabase';
import { EvalTokenRequestSchema } from '@/lib/commerce/validation';
import { checkRateLimit, extractClientIp } from '@/lib/guardrails/rate-limit';
import { redactSecrets } from '@/lib/guardrails/sanitizer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error_code: 'INVALID_INPUT',
        message: 'Request body must be valid JSON.',
      },
      { status: 400 }
    );
  }

  const parsed = EvalTokenRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error_code: 'INVALID_INPUT',
        message: 'Invalid evaluation profile payload.',
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const input = parsed.data;

  try {
    const admin = createSupabaseAdminClient();
    const anon = createSupabaseAnonClient();

    const clientIp = extractClientIp(request);
    const isLocalhost =
      clientIp === '127.0.0.1' ||
      clientIp === '::1' ||
      clientIp === 'unknown-client';
    const rate = await checkRateLimit({
      adminSupabase: admin,
      clientIp,
      scope: 'eval_token',
      maxRequests: isLocalhost ? 600 : 180,
      windowSeconds: 900,
    });

    if (!rate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error_code: 'INVALID_INPUT',
          message: `Evaluation token rate limit exceeded. Retry after ${rate.resetAtIso}.`,
        },
        { status: 429 }
      );
    }

    const email = `eval-${randomUUID()}@eval.twiggy-genie.local`;
    const password = randomBytes(24).toString('base64url');
    const displayName = input.name ?? `Evaluator (${input.city})`;

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        name: displayName,
        city: input.city,
        diet: input.diet,
        is_eval: true,
        label: input.label ?? 'eval-run',
      },
    });

    if (createErr || !created.user) {
      return NextResponse.json(
        {
          ok: false,
          error_code: 'INVALID_INPUT',
          message: redactSecrets(createErr?.message ?? 'Failed to provision isolated eval user.'),
        },
        { status: 500 }
      );
    }

    const userId = created.user.id;
    const deliveryAddress =
      input.delivery_address ?? `${input.city} City Center`;

    const profilePayload = {
      user_id: userId,
      name: displayName,
      email,
      city: input.city,
      diet: input.diet,
      allergens: input.allergens,
      default_budget: input.budget ?? null,
      delivery_address: deliveryAddress,
      delivery_lat: input.delivery_lat ?? null,
      delivery_lng: input.delivery_lng ?? null,
      is_eval: true,
    };

    const { error: profileErr } = await admin
      .from('profiles')
      .upsert(profilePayload, { onConflict: 'user_id' });

    if (profileErr) {
      return NextResponse.json(
        {
          ok: false,
          error_code: 'INVALID_INPUT',
          message: redactSecrets(`Failed persisting eval profile: ${profileErr.message}`),
        },
        { status: 500 }
      );
    }

    const { data: signedIn, error: signInErr } =
      await anon.auth.signInWithPassword({
        email,
        password,
      });

    if (signInErr || !signedIn.session?.access_token) {
      return NextResponse.json(
        {
          ok: false,
          error_code: 'AUTH_REQUIRED',
          message: redactSecrets(signInErr?.message ?? 'Failed signing in isolated eval user.'),
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      token: signedIn.session.access_token,
      token_type: 'Bearer',
      expires_in: signedIn.session.expires_in ?? 3600,
      user_id: userId,
      profile: {
        city: profilePayload.city,
        diet: profilePayload.diet,
        allergens: profilePayload.allergens,
        budget: profilePayload.default_budget,
        delivery_address: profilePayload.delivery_address,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error_code: 'INVALID_INPUT',
        message: redactSecrets(err instanceof Error ? err.message : 'Eval token creation failed.'),
      },
      { status: 500 }
    );
  }
}
