import { NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse, parseJsonBody } from '@/lib/commerce/http';
import { CommerceError } from '@/lib/guardrails/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CreateConversationSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
});

export async function GET(request: Request) {
  try {
    const auth = await resolveRequestAuth(request);
    const { data, error } = await auth.supabase
      .from('conversations')
      .select('id, title, created_at, updated_at')
      .eq('user_id', auth.user.id)
      .order('updated_at', { ascending: false })
      .limit(30);

    if (error) {
      throw new CommerceError('INVALID_INPUT', error.message, 500);
    }

    return NextResponse.json({ ok: true, conversations: data ?? [] });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await resolveRequestAuth(request);
    let title = 'New Genie Order';
    try {
      const body = await parseJsonBody(request);
      const parsed = CreateConversationSchema.safeParse(body);
      if (parsed.success && parsed.data.title) {
        title = parsed.data.title;
      }
    } catch {
      // Optional title
    }

    const { data, error } = await auth.supabase
      .from('conversations')
      .insert({
        user_id: auth.user.id,
        title,
      })
      .select('id, title, created_at, updated_at')
      .single();

    if (error || !data) {
      throw new CommerceError('INVALID_INPUT', error?.message ?? 'Failed creating conversation.', 500);
    }

    return NextResponse.json({ ok: true, conversation: data }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
