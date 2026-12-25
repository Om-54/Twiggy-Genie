import { NextResponse } from 'next/server';
import { resolveRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse } from '@/lib/commerce/http';
import { trackOrder } from '@/lib/commerce/service';
import { TrackOrderSchema } from '@/lib/commerce/validation';
import { CommerceError } from '@/lib/guardrails/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    const { id } = await context.params;
    const parsed = TrackOrderSchema.safeParse({ order_id: id });
    if (!parsed.success) {
      throw new CommerceError('ORDER_NOT_FOUND', `Order ${id} not found.`, 404);
    }
    const tracking = await trackOrder(auth, parsed.data.order_id);
    return NextResponse.json({ ok: true, ...tracking });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
