import { NextResponse } from 'next/server';
import { resolveRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse, parseJsonBody } from '@/lib/commerce/http';
import { mutateCart } from '@/lib/commerce/service';
import { CartMutationSchema } from '@/lib/commerce/validation';
import { CommerceError } from '@/lib/guardrails/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = await resolveRequestAuth(request);
    const body = await parseJsonBody(request);
    const parsed = CartMutationSchema.safeParse(body);
    if (!parsed.success) {
      throw new CommerceError('INVALID_INPUT', 'Invalid cart item payload.', 400, {
        validation: parsed.error.flatten(),
      });
    }

    const cart = await mutateCart(auth, parsed.data);
    return NextResponse.json({ ok: true, ...cart });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
