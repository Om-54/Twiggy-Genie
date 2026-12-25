import { NextResponse } from 'next/server';
import { resolveOptionalRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse } from '@/lib/commerce/http';
import { getRestaurantMenu } from '@/lib/commerce/service';
import { DietSchema, RestaurantIdSchema } from '@/lib/commerce/validation';
import { CommerceError } from '@/lib/guardrails/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveOptionalRequestAuth(request);
    const { id } = await context.params;
    const parsedId = RestaurantIdSchema.safeParse(id);
    if (!parsedId.success) {
      throw new CommerceError('INVALID_INPUT', `Invalid restaurant ID: ${id}`, 404);
    }

    const { searchParams } = new URL(request.url);
    const rawDiet = searchParams.get('diet');
    const diet = rawDiet ? DietSchema.parse(rawDiet) : undefined;

    const parseOptionalInt = (key: string): number | undefined => {
      const val = searchParams.get(key);
      if (!val) return undefined;
      const num = Number(val);
      return Number.isFinite(num) ? Math.trunc(num) : undefined;
    };

    const menu = await getRestaurantMenu(auth, parsedId.data, {
      compatibleOnly: searchParams.get('compatible_only') === 'true',
      diet,
      maxPrice: parseOptionalInt('max_price'),
      minSpice: parseOptionalInt('min_spice'),
      maxSpice: parseOptionalInt('max_spice'),
      query: searchParams.get('q') ?? undefined,
    });

    return NextResponse.json({ ok: true, ...menu });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
