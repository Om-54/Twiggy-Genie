import { NextResponse } from 'next/server';
import { resolveOptionalRequestAuth } from '@/lib/auth/session';
import { createSupabaseAdminClient, hasPrivilegedDbAccess } from '@/lib/database/supabase';
import { checkRateLimit, extractClientIp } from '@/lib/guardrails/rate-limit';
import { redactSecrets } from '@/lib/guardrails/sanitizer';
import { sanitizeSupportPageContext } from '@/lib/support/support-context';
import { handleSupportChatTurn } from '@/lib/support/support-intents';
import { SupportChatRequestSchema } from '@/lib/support/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 20;

export async function POST(request: Request) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, error_code: 'INVALID_INPUT', message: 'Invalid JSON request body.' },
        { status: 400 }
      );
    }

    const parsed = SupportChatRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error_code: 'INVALID_INPUT',
          message: 'Please provide a valid support message (1–500 characters).',
        },
        { status: 400 }
      );
    }

    const auth = await resolveOptionalRequestAuth(request);
    const rateKey = auth ? `user:${auth.user.id}` : `ip:${extractClientIp(request)}`;
    const rate = await checkRateLimit({
      adminSupabase: hasPrivilegedDbAccess() ? createSupabaseAdminClient() : null,
      clientIp: rateKey,
      scope: 'support_chat',
      maxRequests: 25,
      windowSeconds: 60,
    });

    if (!rate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error_code: 'RATE_LIMITED',
          message: 'Too many support questions in a short time. Please wait a few seconds and try again.',
        },
        { status: 429 }
      );
    }

    const pageContext = sanitizeSupportPageContext(parsed.data.context);
    const outcome = await handleSupportChatTurn({
      message: parsed.data.message,
      history: parsed.data.history,
      context: pageContext,
      auth,
    });

    return NextResponse.json(outcome, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error_code: 'INTERNAL_ERROR',
        message: redactSecrets(
          err instanceof Error ? err.message : 'Unable to answer right now. Please try again.'
        ),
      },
      { status: 500 }
    );
  }
}
