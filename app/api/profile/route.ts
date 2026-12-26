import { NextResponse } from 'next/server';
import { needsGoogleProfileOnboarding } from '@/lib/auth/oauth';
import { resolveRequestAuth } from '@/lib/auth/session';
import { ProfileUpdateSchema } from '@/lib/commerce/validation';
import { createSupabaseAdminClient, hasPrivilegedDbAccess } from '@/lib/database/supabase';
import { CommerceError } from '@/lib/guardrails/errors';
import { redactSecrets } from '@/lib/guardrails/sanitizer';
import type { ProfileRow } from '@/lib/database/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function errorResponse(err: unknown) {
  if (err instanceof CommerceError) {
    return NextResponse.json(err.toJSON(), { status: err.httpStatus });
  }
  return NextResponse.json(
    {
      ok: false,
      error_code: 'INVALID_INPUT',
      message: redactSecrets(err instanceof Error ? err.message : 'Unexpected server error.'),
    },
    { status: 500 }
  );
}

export async function GET(request: Request) {
  try {
    const auth = await resolveRequestAuth(request);
    const { data, error } = await auth.supabase
      .from('profiles')
      .select('*')
      .eq('user_id', auth.user.id)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { ok: false, error_code: 'INVALID_INPUT', message: redactSecrets(error.message) },
        { status: 500 }
      );
    }

    if (!data) {
      const fallback: Omit<ProfileRow, 'created_at' | 'updated_at'> = {
        user_id: auth.user.id,
        name: (auth.user.user_metadata?.name as string | undefined) ?? auth.user.email?.split('@')[0] ?? 'User',
        email: auth.user.email ?? '',
        delivery_address: 'City Center',
        city: 'Bengaluru',
        diet: 'veg',
        allergens: [],
        default_budget: null,
        max_eta_minutes: null,
        spice_min: null,
        spice_max: null,
        delivery_lat: null,
        delivery_lng: null,
        is_eval: false,
      };
      const { data: inserted, error: insertErr } = await auth.supabase
        .from('profiles')
        .upsert(fallback, { onConflict: 'user_id' })
        .select('*')
        .single();

      if (insertErr) {
        return NextResponse.json(
          { ok: false, error_code: 'INVALID_INPUT', message: redactSecrets(insertErr.message) },
          { status: 500 }
        );
      }
      return NextResponse.json({ ok: true, profile: inserted });
    }

    return NextResponse.json({
      ok: true,
      profile: data,
      needs_onboarding: needsGoogleProfileOnboarding(auth.user, data as ProfileRow),
    });
  } catch (err) {
    return errorResponse(err);
  }
}

async function handleProfileUpdate(request: Request) {
  try {
    const auth = await resolveRequestAuth(request);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new CommerceError('INVALID_INPUT', 'Request body must be valid JSON.', 400);
    }

    const parsed = ProfileUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new CommerceError('INVALID_INPUT', 'Invalid profile parameters.', 400, {
        validation: parsed.error.flatten(),
      });
    }

    const updates = parsed.data;
    const { data: existingProfileData, error: existingErr } = await auth.supabase
      .from('profiles')
      .select('*')
      .eq('user_id', auth.user.id)
      .maybeSingle();

    if (existingErr) {
      return NextResponse.json(
        { ok: false, error_code: 'INVALID_INPUT', message: redactSecrets(existingErr.message) },
        { status: 500 }
      );
    }

    const existingProfile = existingProfileData as ProfileRow | null;
    const effectiveSpiceMin =
      updates.spice_min !== undefined ? updates.spice_min : existingProfile?.spice_min ?? null;
    const effectiveSpiceMax =
      updates.spice_max !== undefined ? updates.spice_max : existingProfile?.spice_max ?? null;

    if (
      effectiveSpiceMin !== null &&
      effectiveSpiceMax !== null &&
      effectiveSpiceMin > effectiveSpiceMax
    ) {
      throw new CommerceError('INVALID_INPUT', 'spice_min cannot exceed spice_max.', 400);
    }

    const writeProfileQuery = existingProfile
      ? auth.supabase
          .from('profiles')
          .update(updates)
          .eq('user_id', auth.user.id)
          .select('*')
          .single()
      : auth.supabase
          .from('profiles')
          .insert({
            user_id: auth.user.id,
            email: auth.user.email ?? '',
            is_eval: false,
            ...updates,
          })
          .select('*')
          .single();

    const { data: updated, error } = await writeProfileQuery;

    if (error) {
      return NextResponse.json(
        { ok: false, error_code: 'INVALID_INPUT', message: redactSecrets(error.message) },
        { status: 500 }
      );
    }

    // Sync cart delivery details, increment cart_version, and invalidate stale order confirmations
    const writeDb = hasPrivilegedDbAccess()
      ? createSupabaseAdminClient()
      : auth.supabase;

    const { data: cart, error: cartReadErr } = await writeDb
      .from('carts')
      .select('id, cart_version')
      .eq('user_id', auth.user.id)
      .maybeSingle();

    if (cartReadErr) {
      return NextResponse.json(
        { ok: false, error_code: 'INVALID_INPUT', message: redactSecrets(cartReadErr.message) },
        { status: 500 }
      );
    }

    if (cart?.id) {
      const { error: cartSyncErr } = await writeDb
        .from('carts')
        .update({
          ...(updates.delivery_address !== undefined
            ? { delivery_address: updates.delivery_address }
            : {}),
          ...(updates.delivery_lat !== undefined
            ? { delivery_lat: updates.delivery_lat }
            : {}),
          ...(updates.delivery_lng !== undefined
            ? { delivery_lng: updates.delivery_lng }
            : {}),
          ...(updates.default_budget !== undefined
            ? { active_budget_rupees: null }
            : {}),
          cart_version: Number(cart.cart_version) + 1,
        })
        .eq('id', cart.id)
        .eq('user_id', auth.user.id);

      if (cartSyncErr) {
        return NextResponse.json(
          { ok: false, error_code: 'INVALID_INPUT', message: redactSecrets(cartSyncErr.message) },
          { status: 500 }
        );
      }

      const { error: confInvErr } = await writeDb
        .from('order_confirmations')
        .update({ status: 'invalidated' })
        .eq('cart_id', cart.id)
        .eq('user_id', auth.user.id)
        .eq('status', 'pending');

      if (confInvErr) {
        return NextResponse.json(
          { ok: false, error_code: 'INVALID_INPUT', message: redactSecrets(confInvErr.message) },
          { status: 500 }
        );
      }
    }

    const isEval = Boolean(existingProfile?.is_eval || auth.user.user_metadata?.is_eval);
    const isGoogleOnboardingPending =
      auth.user.app_metadata?.provider === 'google' &&
      auth.user.user_metadata?.onboarding_completed !== true;
    if (hasPrivilegedDbAccess() && !isEval && isGoogleOnboardingPending) {
      try {
        const admin = createSupabaseAdminClient();
        await admin.auth.admin.updateUserById(auth.user.id, {
          user_metadata: {
            ...(auth.user.user_metadata ?? {}),
            onboarding_completed: true,
          },
        });
      } catch {
        // Non-blocking if running without service-role auth admin in tests/local preview
      }
    }

    return NextResponse.json({
      ok: true,
      profile: updated,
      passportsInvalidated: Boolean(cart?.id),
      needs_onboarding: false,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PUT(request: Request) {
  return handleProfileUpdate(request);
}

export async function PATCH(request: Request) {
  return handleProfileUpdate(request);
}
