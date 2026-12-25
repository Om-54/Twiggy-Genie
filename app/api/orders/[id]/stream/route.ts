import { resolveRequestAuth } from '@/lib/auth/session';
import { apiErrorResponse } from '@/lib/commerce/http';
import { trackOrder } from '@/lib/commerce/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Server-Sent Events (SSE) push stream delivering real simulated order lifecycle transitions
 * (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED | CANCELLED`).
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    const { id } = await context.params;
    const initial = await trackOrder(auth, id);

    const encoder = new TextEncoder();
    let timer: ReturnType<typeof setInterval> | null = null;
    let closed = false;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let lastSignature = `${initial.effectiveStatus}:${initial.events.length}`;
        const sendPayload = (payload: unknown) => {
          if (closed) return;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        };

        sendPayload({
          type: 'order_status',
          orderId: id,
          effectiveStatus: initial.effectiveStatus,
          cancellable: initial.cancellable,
          events: initial.events,
          updatedAt: new Date().toISOString(),
        });

        if (
          initial.effectiveStatus === 'DELIVERED' ||
          initial.effectiveStatus === 'CANCELLED'
        ) {
          closed = true;
          controller.close();
          return;
        }

        const startedMs = Date.now();
        timer = setInterval(async () => {
          if (closed || request.signal.aborted || Date.now() - startedMs > 90_000) {
            if (timer) clearInterval(timer);
            if (!closed) {
              closed = true;
              controller.close();
            }
            return;
          }

          try {
            const latest = await trackOrder(auth, id);
            const sig = `${latest.effectiveStatus}:${latest.events.length}`;
            if (sig !== lastSignature) {
              lastSignature = sig;
              sendPayload({
                type: 'order_status',
                orderId: id,
                effectiveStatus: latest.effectiveStatus,
                cancellable: latest.cancellable,
                events: latest.events,
                updatedAt: new Date().toISOString(),
              });
            }

            if (
              latest.effectiveStatus === 'DELIVERED' ||
              latest.effectiveStatus === 'CANCELLED'
            ) {
              if (timer) clearInterval(timer);
              closed = true;
              controller.close();
            }
          } catch {
            if (timer) clearInterval(timer);
            if (!closed) {
              closed = true;
              controller.close();
            }
          }
        }, 4000);
      },
      cancel() {
        closed = true;
        if (timer) clearInterval(timer);
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
