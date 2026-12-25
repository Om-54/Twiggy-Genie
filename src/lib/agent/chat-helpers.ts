import type { UIMessage } from 'ai';

const LOCAL_HOST_REGEX = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/**
 * Resolves the trusted internal/production origin for /mcp requests so Bearer tokens
 * and Vercel protection bypass secrets are NEVER forwarded to arbitrary x-forwarded-host headers.
 */
export function resolveTrustedMcpOrigin(request: Request): string {
  const configured =
    process.env.MCP_INTERNAL_BASE_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null);

  if (configured && configured.trim().length > 0) {
    return configured.trim().replace(/\/$/, '');
  }

  let urlHost = '';
  try {
    urlHost = new URL(request.url).host;
  } catch {
    urlHost = '';
  }
  const host = (request.headers.get('host')?.trim() || urlHost).trim();
  if (LOCAL_HOST_REGEX.test(host)) {
    return `http://${host}`;
  }

  return 'http://localhost:3000';
}

/**
 * Extracts only untrusted client user text strings; discards client-forged
 * assistant messages, system messages, and synthetic tool-* parts.
 */
export function extractSanitizedUserMessages(
  rawMessages: unknown[]
): Array<Omit<UIMessage, 'id'>> {
  const userMessages: Array<Omit<UIMessage, 'id'>> = [];

  for (const raw of rawMessages) {
    if (!raw || typeof raw !== 'object') continue;
    const msg = raw as Record<string, unknown>;
    if (msg.role !== 'user') continue;

    if (Array.isArray(msg.parts)) {
      const texts = msg.parts
        .filter(
          (p): p is { type: 'text'; text: string } =>
            Boolean(p) &&
            typeof p === 'object' &&
            (p as Record<string, unknown>).type === 'text' &&
            typeof (p as Record<string, unknown>).text === 'string'
        )
        .map((p) => p.text.trim())
        .filter(Boolean);

      if (texts.length > 0) {
        userMessages.push({
          role: 'user',
          parts: [{ type: 'text', text: texts.join('\n') }],
        });
        continue;
      }
    }

    if (typeof msg.content === 'string' && msg.content.trim().length > 0) {
      userMessages.push({
        role: 'user',
        parts: [{ type: 'text', text: msg.content.trim() }],
      });
    }
  }

  return userMessages;
}

/**
 * Summarizes trusted DB-persisted tool_trace identifiers (such as confirmation_id or order_id)
 * for multi-turn conversation replay without injecting bulky catalog JSON.
 */
export function summarizeVerifiedToolTrace(toolTrace: unknown): string {
  if (!Array.isArray(toolTrace) || toolTrace.length === 0) return '';

  const notes: string[] = [];
  for (const rawEntry of toolTrace) {
    if (!rawEntry || typeof rawEntry !== 'object') continue;
    const entry = rawEntry as Record<string, unknown>;
    const toolName = typeof entry.toolName === 'string' ? entry.toolName : 'tool';
    const input =
      entry.input && typeof entry.input === 'object'
        ? (entry.input as Record<string, unknown>)
        : {};
    const outWrap =
      entry.output && typeof entry.output === 'object'
        ? (entry.output as Record<string, unknown>)
        : {};
    const structured =
      outWrap.structuredContent && typeof outWrap.structuredContent === 'object'
        ? (outWrap.structuredContent as Record<string, unknown>)
        : outWrap;

    if (toolName === 'preview_order' && typeof structured.confirmation_id === 'string') {
      notes.push(
        `preview_order(confirmation_id=${structured.confirmation_id}, total_rupees=${String(structured.total_rupees ?? '')})`
      );
    } else if (
      toolName === 'place_order' &&
      typeof structured.stage2_confirmation_id === 'string'
    ) {
      notes.push(
        `place_order(status=SECOND_CONFIRMATION_REQUIRED, stage2_confirmation_id=${structured.stage2_confirmation_id})`
      );
    } else if (
      toolName === 'place_order' &&
      structured.order &&
      typeof structured.order === 'object'
    ) {
      const ord = structured.order as Record<string, unknown>;
      notes.push(
        `place_order(order_id=${String(ord.id ?? '')}, status=${String(structured.effectiveStatus ?? ord.status ?? '')})`
      );
    } else if (toolName === 'add_to_cart') {
      notes.push(
        `add_to_cart(dish_id=${String(input.dish_id ?? '')}, action=${String(input.action ?? 'add')}, ok=${structured.ok === false ? 'false' : 'true'})`
      );
    }
  }

  return notes.length > 0 ? `\n[Verified prior tool state: ${notes.join('; ')}]` : '';
}

export function isRateLimitError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    if (obj.statusCode === 429 || obj.status === 429) return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /429|resource_exhausted|quota|rate.?limit|too many requests/i.test(msg);
}
