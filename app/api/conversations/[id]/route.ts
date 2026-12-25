import { NextResponse } from 'next/server';
import { resolveRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse } from '@/lib/commerce/http';
import { CommerceError } from '@/lib/guardrails/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    const { id } = await context.params;

    const { data: convo, error: convoErr } = await auth.supabase
      .from('conversations')
      .select('id, title, created_at, updated_at')
      .eq('id', id)
      .eq('user_id', auth.user.id)
      .maybeSingle();

    if (convoErr) {
      throw new CommerceError('INVALID_INPUT', convoErr.message, 500);
    }
    if (!convo) {
      throw new CommerceError('ORDER_NOT_FOUND', 'Conversation not found.', 404);
    }

    const { data: messages, error: msgErr } = await auth.supabase
      .from('messages')
      .select('id, role, content, parts, tool_trace, model, token_usage, created_at')
      .eq('conversation_id', convo.id)
      .eq('user_id', auth.user.id)
      .order('created_at', { ascending: true });

    if (msgErr) {
      throw new CommerceError('INVALID_INPUT', msgErr.message, 500);
    }

    return NextResponse.json({
      ok: true,
      conversation: convo,
      messages: messages ?? [],
    });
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

    const { error } = await auth.supabase
      .from('conversations')
      .delete()
      .eq('id', id)
      .eq('user_id', auth.user.id);

    if (error) {
      throw new CommerceError('INVALID_INPUT', error.message, 500);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
