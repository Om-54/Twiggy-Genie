import { NextResponse } from 'next/server';
import { createSupabaseAnonClient } from '@/lib/database/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const checkedAt = new Date().toISOString();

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
          message: error.message,
          checked_at: checkedAt,
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      ok: true,
      service: 'twiggy-genie',
      database: 'connected',
      sample_restaurant_id: data?.[0]?.id ?? null,
      checked_at: checkedAt,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        service: 'twiggy-genie',
        database: 'unconfigured',
        message: err instanceof Error ? err.message : 'Health check failed',
        checked_at: checkedAt,
      },
      { status: 503 }
    );
  }
}
