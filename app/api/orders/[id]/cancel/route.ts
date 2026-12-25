import { NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse } from '@/lib/commerce/http';
import { cancelOrder } from '@/lib/commerce/service';
import { CommerceError } from '@/lib/guardrails/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CancelBodySchema = z.object({
  reason: z.string().trim().max(240).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    const { id } = await context.params;

    let reason: string | undefined;
    try {
      const raw = await request.json();
      const parsed = CancelBodySchema.safeParse(raw);
      if (parsed.success) reason = parsed.data.reason;
    } catch {
      // Optional JSON body
    }

    if (!id || id.length < 4) {
      throw new CommerceError('ORDER_NOT_FOUND', `Order ${id} not found.`, 404);
    }

    const cancelled = await cancelOrder(auth, id, reason);
    return NextResponse.json({ ok: true, ...cancelled });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
