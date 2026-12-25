import { NextResponse } from 'next/server';
import { CommerceError } from '@/lib/guardrails/errors';
import { redactSecrets } from '@/lib/guardrails/sanitizer';

export function apiErrorResponse(err: unknown): NextResponse {
  if (err instanceof CommerceError) {
    return NextResponse.json(err.toJSON(), { status: err.httpStatus });
  }
  return NextResponse.json(
    {
      ok: false,
      error_code: 'INVALID_INPUT',
      message: redactSecrets(
        err instanceof Error ? err.message : 'Unexpected server error.'
      ),
    },
    { status: 500 }
  );
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new CommerceError('INVALID_INPUT', 'Request body must be valid JSON.', 400);
  }
}
