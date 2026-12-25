import { NextResponse } from 'next/server';
import { resolveRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse } from '@/lib/commerce/http';
import { advanceDemoOrderStage } from '@/lib/commerce/service';
import { CommerceError } from '@/lib/guardrails/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    const { id } = await context.params;
    if (!id || id.length < 4) {
      throw new CommerceError('ORDER_NOT_FOUND', `Order ${id} not found.`, 404);
    }
    const updated = await advanceDemoOrderStage(auth, id);
    return NextResponse.json({ ok: true, ...updated });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
