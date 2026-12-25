import { NextResponse } from 'next/server';
import { isLocalPreviewEnabled } from '@/lib/database/preview-mode';
import { createSupabaseAnonClient } from '@/lib/database/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const checkedAt = new Date().toISOString();
  const localPreview = isLocalPreviewEnabled();
  const geminiConfigured = Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY);

  try {
    const supabase = createSupabaseAnonClient();
    const { data, error } = await supabase
      .from('restaurants')
      .select('id')
      .limit(1);

    if (error) {
      return NextResponse.json(
        {
          ok: false,
          service: 'twiggy-genie',
          database: 'error',
          local_preview: localPreview,
          gemini_configured: geminiConfigured,
          message: error.message,
          checked_at: checkedAt,
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      ok: true,
      service: 'twiggy-genie',
      database: localPreview ? 'local-preview' : 'connected',
      local_preview: localPreview,
      gemini_configured: geminiConfigured,
      sample_restaurant_id: data?.[0]?.id ?? null,
      checked_at: checkedAt,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        service: 'twiggy-genie',
        database: 'unconfigured',
        local_preview: false,
        gemini_configured: geminiConfigured,
        message: err instanceof Error ? err.message : 'Health check failed',
        checked_at: checkedAt,
      },
      { status: 503 }
    );
  }
}
