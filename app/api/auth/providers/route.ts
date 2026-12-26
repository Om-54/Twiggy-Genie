import { NextResponse } from 'next/server';
import { isGoogleOAuthEnabled } from '@/lib/auth/oauth';
import { isLocalPreviewEnabled } from '@/lib/database/preview-mode';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const localPreview = isLocalPreviewEnabled();
  const google = await isGoogleOAuthEnabled();

  return NextResponse.json(
    {
      ok: true,
      google,
      email: true,
      local_preview: localPreview,
    },
    {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    }
  );
}
