import { NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse, parseJsonBody } from '@/lib/commerce/http';
import { mutateCart } from '@/lib/commerce/service';
import { DishIdSchema } from '@/lib/commerce/validation';
import { CommerceError } from '@/lib/guardrails/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PatchCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(50),
  approve_budget_override: z.boolean().optional().default(false),
});

async function resolveDishIdFromParam(
  auth: Awaited<ReturnType<typeof resolveRequestAuth>>,
  idParam: string
): Promise<string> {
  if (/^D\d{4}$/.test(idParam)) {
    return idParam;
  }

  const { data } = await auth.supabase
    .from('cart_items')
    .select('dish_id')
    .eq('id', idParam)
    .maybeSingle();

  if (!data?.dish_id) {
    throw new CommerceError('INVALID_INPUT', `Cart item ${idParam} not found.`, 404);
  }
  return DishIdSchema.parse(data.dish_id);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    const { id } = await context.params;
    const body = await parseJsonBody(request);
    const parsed = PatchCartItemSchema.safeParse(body);
    if (!parsed.success) {
      throw new CommerceError('INVALID_INPUT', 'Invalid quantity payload.', 400, {
        validation: parsed.error.flatten(),
      });
    }

    const dishId = await resolveDishIdFromParam(auth, id);
    const cart = await mutateCart(auth, {
      action: parsed.data.quantity === 0 ? 'remove' : 'set_quantity',
      dish_id: dishId,
      quantity: parsed.data.quantity,
      approve_budget_override: parsed.data.approve_budget_override,
    });

    return NextResponse.json({ ok: true, ...cart });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    const { id } = await context.params;
    const dishId = await resolveDishIdFromParam(auth, id);
    const cart = await mutateCart(auth, {
      action: 'remove',
      dish_id: dishId,
      quantity: 0,
    });
    return NextResponse.json({ ok: true, ...cart });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
