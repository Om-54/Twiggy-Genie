import { google } from '@ai-sdk/google';
import { createMCPClient } from '@ai-sdk/mcp';
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  type UIMessage,
  type UIMessageChunk,
} from 'ai';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  extractSanitizedUserMessages,
  isRateLimitError,
  resolveTrustedMcpOrigin,
  summarizeVerifiedToolTrace,
} from '@/lib/agent/chat-helpers';
import { createLocalDemoMcpStream } from '@/lib/agent/local-demo-agent';
import { buildGenieSystemInstructions } from '@/lib/agent/prompts';
import { resolveRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse, parseJsonBody } from '@/lib/commerce/http';
import { loadUserOrderMemory } from '@/lib/commerce/order-memory';
import { loadOrCreateUserProfile } from '@/lib/commerce/service';
import { isLocalPreviewEnabled } from '@/lib/database/preview-mode';
import { createSupabaseAdminClient, hasPrivilegedDbAccess } from '@/lib/database/supabase';
import { CommerceError } from '@/lib/guardrails/errors';
import { checkRateLimit } from '@/lib/guardrails/rate-limit';
import { redactSecrets } from '@/lib/guardrails/sanitizer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

function compactToolOutputForPersistence(output: unknown): unknown {
  if (!output || typeof output !== 'object') return output;
  const obj = output as Record<string, unknown>;
  const sc =
    obj.structuredContent && typeof obj.structuredContent === 'object'
      ? (obj.structuredContent as Record<string, unknown>)
      : null;
  const target = sc ?? obj;

  if (Array.isArray(target.restaurants) || Array.isArray(target.topMatchingDishes)) {
    const trimmed = {
      ...target,
      restaurants: Array.isArray(target.restaurants)
        ? target.restaurants.slice(0, 3)
        : target.restaurants,
      topMatchingDishes: Array.isArray(target.topMatchingDishes)
        ? target.topMatchingDishes.slice(0, 4)
        : target.topMatchingDishes,
    };
    return sc ? { ...obj, structuredContent: trimmed } : trimmed;
  }

  return output;
}

const IncomingChatBodySchema = z.object({
  conversationId: z.string().uuid().optional(),
  messages: z.array(z.unknown()).min(1).max(100),
});

interface BufferedTurnResult {
  ok: true;
  stream: ReadableStream<UIMessageChunk>;
}

interface BufferedTurnRateLimited {
  ok: false;
  rateLimited: true;
  message: string;
}

interface BufferedTurnFailed {
  ok: false;
  rateLimited: false;
  error: unknown;
}

async function startModelTurnWithPrecommitCheck(params: {
  modelId: string;
  instructions: string;
  modelMessages: Awaited<ReturnType<typeof convertToModelMessages>>;
  mcpTools: Awaited<ReturnType<Awaited<ReturnType<typeof createMCPClient>>['tools']>>;
  abortSignal: AbortSignal;
  onEndPersist: (event: {
    text: string;
    steps: ReadonlyArray<{
      toolResults?: ReadonlyArray<{ toolName: string; input: unknown; output: unknown }>;
    }>;
    usage: unknown;
  }) => Promise<void>;
  onCleanupClient: () => Promise<void>;
}): Promise<BufferedTurnResult | BufferedTurnRateLimited | BufferedTurnFailed> {
  const turnStartedAt = Date.now();
  let capturedError: unknown = null;

  const result = streamText({
    model: google(params.modelId),
    instructions: params.instructions,
    messages: params.modelMessages,
    tools: params.mcpTools,
    maxRetries: 1,
    stopWhen: isStepCount(8),
    abortSignal: params.abortSignal,
    onEnd: async ({ text, steps, totalUsage, usage }) => {
      try {
        await Promise.race([
          params.onEndPersist({
            text,
            steps,
            usage: totalUsage ?? usage,
          }),
          new Promise<void>((resolve) => setTimeout(resolve, 4000)),
        ]);
      } finally {
        await Promise.race([
          params.onCleanupClient().catch(() => {}),
          new Promise<void>((resolve) => setTimeout(resolve, 500)),
        ]);
      }
    },
    onAbort: async () => {
      await Promise.race([
        params.onCleanupClient().catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 500)),
      ]);
    },
    onError: async ({ error }) => {
      capturedError = error;
      console.error(
        '[Genie Chat Error]',
        redactSecrets(error instanceof Error ? error.message : String(error))
      );
    },
  });

  const uiStream = result.toUIMessageStream({
    messageMetadata: ({ part }) =>
      part.type === 'finish'
        ? {
            usage: part.totalUsage,
            model: params.modelId,
            latencyMs: Date.now() - turnStartedAt,
          }
        : undefined,
  });

  const reader = uiStream.getReader();
  const buffered: UIMessageChunk[] = [];

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        if (capturedError && isRateLimitError(capturedError)) {
          return {
            ok: false,
            rateLimited: true,
            message: redactSecrets(
              capturedError instanceof Error ? capturedError.message : String(capturedError)
            ),
          };
        }
        if (capturedError) {
          return { ok: false, rateLimited: false, error: capturedError };
        }
        const emptyReplay = new ReadableStream<UIMessageChunk>({
          start(controller) {
            for (const c of buffered) controller.enqueue(c);
            controller.close();
          },
        });
        return { ok: true, stream: emptyReplay };
      }

      if (value.type === 'error') {
        await reader.cancel().catch(() => {});
        const errCandidate = capturedError ?? value.errorText;
        if (isRateLimitError(errCandidate) || isRateLimitError(value.errorText)) {
          return {
            ok: false,
            rateLimited: true,
            message: redactSecrets(value.errorText || 'AI provider rate limit exceeded.'),
          };
        }
        return {
          ok: false,
          rateLimited: false,
          error: capturedError ?? new Error(value.errorText || 'Streaming error'),
        };
      }

      buffered.push(value);

      // Wait to commit HTTP 200 until actual model content/tool activity or completion starts
      if (
        value.type === 'text-start' ||
        value.type === 'text-delta' ||
        value.type === 'tool-input-start' ||
        value.type === 'tool-input-available' ||
        value.type === 'finish'
      ) {
        const committedStream = new ReadableStream<UIMessageChunk>({
          start(controller) {
            for (const c of buffered) controller.enqueue(c);
          },
          async pull(controller) {
            try {
              const next = await reader.read();
              if (next.done) {
                controller.close();
                return;
              }
              controller.enqueue(next.value);
            } catch (err) {
              controller.error(err);
            }
          },
          async cancel(reason) {
            await reader.cancel(reason).catch(() => {});
          },
        });
        return { ok: true, stream: committedStream };
      }
    }
  } catch (err) {
    await reader.cancel().catch(() => {});
    if (isRateLimitError(err) || isRateLimitError(capturedError)) {
      return {
        ok: false,
        rateLimited: true,
        message: redactSecrets(err instanceof Error ? err.message : String(err)),
      };
    }
    return { ok: false, rateLimited: false, error: capturedError ?? err };
  }
}

export async function POST(request: Request) {
  const clientState: {
    current: Awaited<ReturnType<typeof createMCPClient>> | null;
  } = { current: null };

  const closeActiveClient = async () => {
    if (clientState.current) {
      const c = clientState.current;
      clientState.current = null;
      await c.close().catch(() => {});
    }
  };

  try {
    const geminiConfigured = Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY);
    const localPreviewFallback = !geminiConfigured && isLocalPreviewEnabled();

    if (!geminiConfigured && !localPreviewFallback) {
      return NextResponse.json(
        {
          ok: false,
          error_code: 'INVALID_INPUT',
          message:
            'GOOGLE_GENERATIVE_AI_API_KEY is not configured on the server.',
        },
        { status: 503 }
      );
    }

    const auth = await resolveRequestAuth(request);
    if (!auth.accessToken) {
      throw new CommerceError('AUTH_REQUIRED', 'Missing active access token.', 401);
    }

    // Per-user rate limit on chat turns to protect Gemini quota and backend resources
    const adminSupabase = hasPrivilegedDbAccess()
      ? createSupabaseAdminClient()
      : null;
    const rateCheck = await checkRateLimit({
      adminSupabase,
      clientIp: auth.user.id,
      scope: 'genie-chat-user',
      maxRequests: Number(process.env.CHAT_RATE_LIMIT_PER_MIN ?? 40),
      windowSeconds: 60,
    });
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error_code: 'RATE_LIMITED',
          message: 'Too many chat requests in this window. Please retry shortly.',
        },
        { status: 429, headers: { 'Retry-After': '15' } }
      );
    }

    const rawBody = await parseJsonBody(request);
    const parsed = IncomingChatBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new CommerceError('INVALID_INPUT', 'Invalid chat request payload.', 400);
    }

    // Never trust client-injected assistant messages, system prompts, or synthetic tool-* parts
    const sanitizedUserMessages = extractSanitizedUserMessages(parsed.data.messages);
    if (sanitizedUserMessages.length === 0) {
      throw new CommerceError('INVALID_INPUT', 'At least one user message is required.', 400);
    }

    const lastUserMessage = sanitizedUserMessages[sanitizedUserMessages.length - 1]!;
    const lastUserText = lastUserMessage.parts
      .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
      .map((p) => p.text)
      .join('\n');

    const profile = await loadOrCreateUserProfile(auth);

    // Parallelize order memory & existing conversation/history lookup to reduce pre-stream latency
    let conversationId = parsed.data.conversationId ?? null;
    let verifiedMessagesForModel: Array<Omit<UIMessage, 'id'>> = [];
    const collectedPriorTraces: unknown[] = [];

    const [orderMemory, convoRes, dbMessagesRes] = await Promise.all([
      loadUserOrderMemory(auth, profile),
      conversationId
        ? auth.supabase
            .from('conversations')
            .select('id')
            .eq('id', conversationId)
            .eq('user_id', auth.user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      conversationId
        ? auth.supabase
            .from('messages')
            .select('role, content, tool_trace')
            .eq('conversation_id', conversationId)
            .eq('user_id', auth.user.id)
            .order('created_at', { ascending: true })
            .limit(12)
        : Promise.resolve({ data: null }),
    ]);

    if (conversationId) {
      if (!convoRes.data) {
        conversationId = null;
      } else {
        for (const row of (dbMessagesRes.data ?? []) as Array<{
          role: 'user' | 'assistant';
          content: string;
          tool_trace: unknown;
        }>) {
          if (Array.isArray(row.tool_trace)) {
            collectedPriorTraces.push(...row.tool_trace);
          }
          if (row.role === 'user' && row.content.trim()) {
            verifiedMessagesForModel.push({
              role: 'user',
              parts: [{ type: 'text', text: row.content }],
            });
          } else if (row.role === 'assistant') {
            const traceSuffix = summarizeVerifiedToolTrace(row.tool_trace);
            const combined = `${row.content}${traceSuffix}`.trim();
            if (combined) {
              verifiedMessagesForModel.push({
                role: 'assistant',
                parts: [{ type: 'text', text: combined }],
              });
            }
          }
        }
      }
    }

    if (!conversationId) {
      const titleSnippet = lastUserText.slice(0, 60).trim() || 'New Genie Order';
      const { data: createdConvo } = await auth.supabase
        .from('conversations')
        .insert({
          user_id: auth.user.id,
          title: titleSnippet,
        })
        .select('id')
        .single();
      conversationId = createdConvo?.id ?? null;
      verifiedMessagesForModel = sanitizedUserMessages;
    } else {
      verifiedMessagesForModel.push(lastUserMessage);
    }

    if (conversationId && lastUserText) {
      await auth.supabase.from('messages').insert({
        conversation_id: conversationId,
        user_id: auth.user.id,
        role: 'user',
        content: lastUserText,
        parts: [{ type: 'text', text: lastUserText }],
      });
    }

    const origin = resolveTrustedMcpOrigin(request);
    const mcpUrl = `${origin}/mcp`;
    const mcpHeaders: Record<string, string> = {
      Authorization: `Bearer ${auth.accessToken}`,
      ...(process.env.VERCEL_AUTOMATION_BYPASS_SECRET
        ? { 'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET }
        : {}),
    };

    if (localPreviewFallback) {
      const client = await createMCPClient({
        transport: {
          type: 'http',
          url: mcpUrl,
          headers: mcpHeaders,
          terminateSessionOnClose: false,
        },
        clientName: 'twiggy-genie-local-demo',
        version: '1.0.0',
      });
      clientState.current = client;
      const mcpTools = await client.tools();

      const localStream = createLocalDemoMcpStream({
        userText: lastUserText,
        profile,
        orderMemory,
        priorToolTraces: collectedPriorTraces,
        mcpTools: mcpTools as Record<string, unknown>,
        supabase: auth.supabase,
        onComplete: async ({ text, toolTrace }) => {
          if (!conversationId) return;
          await auth.supabase.from('messages').insert({
            conversation_id: conversationId,
            user_id: auth.user.id,
            role: 'assistant',
            content: text,
            parts: [{ type: 'text', text }],
            tool_trace: toolTrace,
            model: 'local-demo-mcp-parser',
            token_usage: null,
          });
          await auth.supabase
            .from('conversations')
            .update({ updated_at: new Date().toISOString() })
            .eq('id', conversationId);
        },
        onCleanup: async () => {
          await client.close().catch(() => {});
          if (clientState.current === client) clientState.current = null;
        },
      });

      return createUIMessageStreamResponse({
        stream: localStream,
        headers: conversationId ? { 'X-Conversation-Id': conversationId } : undefined,
      });
    }

    const primaryModelId = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite';
    const fallbackModelId = process.env.GEMINI_FALLBACK_MODEL?.trim() || null;

    // Initialize remote MCP client once per request so model fallbacks reuse discovered tools
    const client = await createMCPClient({
      transport: {
        type: 'http',
        url: mcpUrl,
        headers: mcpHeaders,
        terminateSessionOnClose: false,
      },
      clientName: 'twiggy-genie-agent',
      version: '1.0.0',
    });
    clientState.current = client;
    const mcpTools = await client.tools();
    const modelMessages = await convertToModelMessages(verifiedMessagesForModel, {
      tools: mcpTools,
    });
    const systemInstructions = buildGenieSystemInstructions(
      profile,
      new Date(),
      orderMemory
    );

    const executeAttempt = async (modelToUse: string) =>
      startModelTurnWithPrecommitCheck({
        modelId: modelToUse,
        instructions: systemInstructions,
        modelMessages,
        mcpTools,
        abortSignal: request.signal,
        onCleanupClient: async () => {
          await client.close().catch(() => {});
          if (clientState.current === client) clientState.current = null;
        },
        onEndPersist: async ({ text, steps, usage }) => {
          if (!conversationId) return;
          try {
            const toolTrace = steps.flatMap((step, stepIndex) =>
              (step.toolResults ?? []).map((tr) => ({
                step: stepIndex + 1,
                toolName: tr.toolName,
                input: tr.input,
                output: compactToolOutputForPersistence(tr.output),
              }))
            );

            await Promise.all([
              auth.supabase.from('messages').insert({
                conversation_id: conversationId,
                user_id: auth.user.id,
                role: 'assistant',
                content: text,
                parts: [{ type: 'text', text }],
                tool_trace: toolTrace,
                model: modelToUse,
                token_usage: usage as unknown as Record<string, unknown>,
              }),
              auth.supabase
                .from('conversations')
                .update({ updated_at: new Date().toISOString() })
                .eq('id', conversationId),
            ]);
          } catch {
            // Non-fatal persistence failure should not break stream completion
          }
        },
      });

    let turnResult = await executeAttempt(primaryModelId);

    if (!turnResult.ok && turnResult.rateLimited && fallbackModelId && fallbackModelId !== primaryModelId) {
      turnResult = await executeAttempt(fallbackModelId);
    }

    if (!turnResult.ok) {
      await closeActiveClient();
      if (turnResult.rateLimited) {
        return NextResponse.json(
          {
            ok: false,
            error_code: 'RATE_LIMITED',
            message: turnResult.message || 'Gemini API rate limit reached. Please retry.',
          },
          { status: 429, headers: { 'Retry-After': '15' } }
        );
      }
      throw turnResult.error;
    }

    return createUIMessageStreamResponse({
      stream: turnResult.stream,
      headers: conversationId ? { 'X-Conversation-Id': conversationId } : undefined,
    });
  } catch (err) {
    await closeActiveClient();
    return apiErrorResponse(err);
  }
}
