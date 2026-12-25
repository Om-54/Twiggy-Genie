import { NextResponse } from 'next/server';
import { resolveOptionalRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse } from '@/lib/commerce/http';
import { searchRestaurantsAndDishes } from '@/lib/commerce/service';
import { CitySchema, DietSchema } from '@/lib/commerce/validation';
import { CommerceError } from '@/lib/guardrails/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await resolveOptionalRequestAuth(request);
    const { searchParams } = new URL(request.url);

    const rawCity = searchParams.get('city');
    const rawDiet = searchParams.get('diet');

    const city = rawCity ? CitySchema.parse(rawCity) : undefined;
    const diet = rawDiet ? DietSchema.parse(rawDiet) : undefined;

    const parseOptionalInt = (key: string): number | undefined => {
      const val = searchParams.get(key);
      if (!val) return undefined;
      const num = Number(val);
      if (!Number.isFinite(num)) {
        throw new CommerceError('INVALID_INPUT', `Query parameter ${key} must be numeric.`, 400);
      }
      return Math.trunc(num);
    };

    const parseOptionalFloat = (key: string): number | undefined => {
      const val = searchParams.get(key);
      if (!val) return undefined;
      const num = Number(val);
      if (!Number.isFinite(num)) {
        throw new CommerceError('INVALID_INPUT', `Query parameter ${key} must be numeric.`, 400);
      }
      return num;
    };

    const allergensParam = searchParams.get('allergens');
    const excludeAllergens = allergensParam
      ? allergensParam
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

    const openParam = searchParams.get('is_open') ?? searchParams.get('open_only');
    const openOnly = openParam === null ? true : openParam !== 'false';

    const result = await searchRestaurantsAndDishes(auth, {
      city,
      cuisine: searchParams.get('cuisine') ?? undefined,
      query: searchParams.get('q') ?? searchParams.get('query') ?? undefined,
      openOnly,
      maxPriceBand: parseOptionalInt('price_band'),
      maxBudgetRupees: parseOptionalInt('max_budget') ?? parseOptionalInt('max_price'),
      maxEtaMinutes: parseOptionalInt('max_eta'),
      minSpiceLevel: parseOptionalInt('min_spice'),
      maxSpiceLevel: parseOptionalInt('max_spice'),
      minRating: parseOptionalFloat('min_rating'),
      jainOnly: searchParams.get('jain') === 'true',
      diet,
      excludeAllergens,
      limit: parseOptionalInt('limit'),
      allowCrossCityBrowse: Boolean(rawCity),
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
