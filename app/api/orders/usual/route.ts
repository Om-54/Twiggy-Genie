import { NextResponse } from 'next/server';
import { resolveRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse } from '@/lib/commerce/http';
import { loadUserOrderMemory } from '@/lib/commerce/order-memory';
import { loadOrCreateUserProfile } from '@/lib/commerce/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await resolveRequestAuth(request);
    const profile = await loadOrCreateUserProfile(auth);
    const memory = await loadUserOrderMemory(auth, profile);
    return NextResponse.json({ ok: true, ...memory });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
