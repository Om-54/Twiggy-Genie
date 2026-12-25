import { NextResponse } from 'next/server';
import { resolveRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse, parseJsonBody } from '@/lib/commerce/http';
import { listUserOrders, placeOrder } from '@/lib/commerce/service';
import { PlaceOrderSchema } from '@/lib/commerce/validation';
import { CommerceError } from '@/lib/guardrails/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await resolveRequestAuth(request);
    const orders = await listUserOrders(auth);
    return NextResponse.json({ ok: true, orders });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await resolveRequestAuth(request);
    const body = await parseJsonBody(request);
    const parsed = PlaceOrderSchema.safeParse(body);
    if (!parsed.success) {
      throw new CommerceError('INVALID_INPUT', 'Invalid order placement payload.', 400, {
        validation: parsed.error.flatten(),
      });
    }

    const result = await placeOrder(auth, parsed.data);
    if ('status' in result && result.status === 'SECOND_CONFIRMATION_REQUIRED') {
      return NextResponse.json(result, { status: 428 });
    }
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
