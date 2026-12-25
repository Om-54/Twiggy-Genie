import { NextResponse } from 'next/server';
import { resolveRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse } from '@/lib/commerce/http';
import { viewCart } from '@/lib/commerce/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await resolveRequestAuth(request);
    const cart = await viewCart(auth);
    return NextResponse.json({ ok: true, ...cart });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
