import { NextResponse } from 'next/server';
import { resolveRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse, parseJsonBody } from '@/lib/commerce/http';
import { previewOrder } from '@/lib/commerce/service';
import { PreviewOrderSchema } from '@/lib/commerce/validation';
import { CommerceError } from '@/lib/guardrails/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = await resolveRequestAuth(request);
    let body: unknown = {};
    const contentLength = request.headers.get('content-length');
    if (contentLength && Number(contentLength) > 0) {
      body = await parseJsonBody(request);
    } else {
      try {
        body = await request.json();
      } catch {
        body = {};
      }
    }

    const parsed = PreviewOrderSchema.safeParse(body);
    if (!parsed.success) {
      throw new CommerceError('INVALID_INPUT', 'Invalid preview order payload.', 400, {
        validation: parsed.error.flatten(),
      });
    }

    const preview = await previewOrder(auth, parsed.data);
    return NextResponse.json({ ok: true, ...preview });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
