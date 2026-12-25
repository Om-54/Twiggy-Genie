'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FastForward,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import { Button, Card, StatusPill } from '@/components/ui/primitives';
import type { OrderTrackingResponse } from '@/lib/commerce/types';
import type { OrderStatus } from '@/lib/database/types';

const STAGES: Exclude<OrderStatus, 'CANCELLED'>[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export default function OrderTrackingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [tracking, setTracking] = useState<OrderTrackingResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const fetchLatest = () => {
      fetch(`/api/orders/${encodeURIComponent(id)}`)
        .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
        .then(({ ok, json }) => {
          if (!active) return;
          if (!ok || !json.ok) {
            setError(json.message ?? 'Order not found.');
            return;
          }
          setTracking(json as OrderTrackingResponse);
          setError(null);
        })
        .catch((err) => {
          if (active) {
            setError(err instanceof Error ? err.message : 'Unable to load order.');
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    fetchLatest();
    let es: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      es = new EventSource(`/api/orders/${encodeURIComponent(id)}/stream`);
      es.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as {
            effectiveStatus?: OrderStatus;
            cancellable?: boolean;
            events?: OrderTrackingResponse['events'];
          };
          if (active && payload.effectiveStatus) {
            setTracking((prev) =>
              prev
                ? {
                    ...prev,
                    effectiveStatus: payload.effectiveStatus!,
                    cancellable: Boolean(payload.cancellable),
                    events: Array.isArray(payload.events) ? payload.events : prev.events,
                  }
                : prev
            );
          }
        } catch {
          // Ignore malformed SSE event
        }
      };
      es.onerror = () => {
        es?.close();
      };
    }

    const timer = setInterval(fetchLatest, 10000);
    return () => {
      active = false;
      es?.close();
      clearInterval(timer);
    };
  }, [id]);

  async function handleCancel() {
    setBusy(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(id)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Cancelled by user on tracking page.' }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.message ?? 'Unable to cancel order.');
      } else {
        setTracking(json as OrderTrackingResponse);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAdvanceDemo() {
    setBusy(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(id)}/advance`, {
        method: 'POST',
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setTracking(json as OrderTrackingResponse);
      }
    } finally {
      setBusy(false);
    }
  }

  const currentStageIndex = tracking
    ? STAGES.indexOf(tracking.effectiveStatus as Exclude<OrderStatus, 'CANCELLED'>)
    : -1;

  return (
    <div className="min-h-screen bg-[#FFFBF5]">
      <AppHeader />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="mb-4">
          <Link
            href="/orders"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] hover:text-[#EA580C]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Orders
          </Link>
        </div>

        <div className="mb-6 flex items-center gap-2 rounded-2xl border border-[#FED7AA] bg-[#FFF0E5] px-4 py-3 text-xs font-semibold text-[#9A3412]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          SIMULATED ORDER — DEMO MODE: Orders follow persistent timestamp progression with no real payment or dispatch.
        </div>

        {loading ? (
          <Card className="p-8 text-center text-sm text-[#57534E]">Loading order status...</Card>
        ) : error && !tracking ? (
          <Card className="border-[#FECDD3] bg-[#FFE4E6] p-6 text-sm font-medium text-[#9F1239]">
            {error}
          </Card>
        ) : tracking ? (
          <div className="space-y-6">
            <Card className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-display text-2xl font-extrabold">
                      Order {tracking.order.id}
                    </h1>
                    <StatusPill
                      tone={
                        tracking.effectiveStatus === 'CANCELLED'
                          ? 'fail'
                          : tracking.effectiveStatus === 'DELIVERED'
                            ? 'pass'
                            : 'accent'
                      }
                    >
                      {tracking.effectiveStatus}
                    </StatusPill>
                  </div>
                  <p className="mt-1 text-sm text-[#57534E]">
                    {tracking.order.restaurant_name} ({tracking.order.restaurant_id}) • Delivering to{' '}
                    <span className="font-medium text-[#1C1917]">
                      {tracking.order.delivery_address} ({tracking.order.delivery_city})
                    </span>
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 font-mono text-xs text-[#57534E]">
                    <Clock className="h-3.5 w-3.5 text-[#EA580C]" />
                    Estimated delivery: {tracking.order.eta_minutes} min • Total ₹
                    {tracking.order.total_rupees} (₹0 hidden fees)
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {tracking.cancellable && (
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={busy}
                      onClick={handleCancel}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel Order
                    </Button>
                  )}
                  {tracking.effectiveStatus !== 'CANCELLED' &&
                    tracking.effectiveStatus !== 'DELIVERED' && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={handleAdvanceDemo}
                      >
                        <FastForward className="h-3.5 w-3.5" />
                        Advance Demo Stage
                      </Button>
                    )}
                </div>
              </div>

              {error && (
                <div className="mt-4 rounded-xl border border-[#FECDD3] bg-[#FFE4E6] px-3 py-2 text-xs text-[#9F1239]">
                  {error}
                </div>
              )}

              {/* 5-stage stepper */}
              {tracking.effectiveStatus === 'CANCELLED' ? (
                <div className="mt-6 rounded-xl border border-[#FECDD3] bg-[#FFE4E6] p-4 text-sm font-semibold text-[#9F1239]">
                  This simulated order was cancelled while eligible.
                </div>
              ) : (
                <div className="mt-6 grid gap-3 sm:grid-cols-5">
                  {STAGES.map((stage, idx) => {
                    const completed = idx <= currentStageIndex;
                    const active = idx === currentStageIndex;
                    return (
                      <div
                        key={stage}
                        className={`rounded-xl border p-3 text-xs ${
                          active
                            ? 'border-[#EA580C] bg-[#FFF0E5] text-[#9A3412]'
                            : completed
                              ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]'
                              : 'border-[#E7E0D6] bg-[#F7F3EC] text-[#57534E]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-bold">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>{idx + 1}. {stage.replace(/_/g, ' ')}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Items & Event Timeline */}
            <div className="grid gap-6 md:grid-cols-2">
              <Card className="p-5">
                <h2 className="font-display text-base font-bold">Order Items</h2>
                <div className="mt-3 space-y-2.5">
                  {tracking.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-xl bg-[#F7F3EC] px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#1C1917]">
                          {item.quantity} × {item.dish_name}
                        </p>
                        <p className="font-mono text-[11px] text-[#57534E]">
                          {item.dish_id} • {item.veg_type}
                          {item.jain_friendly ? ' • jain' : ''}
                        </p>
                      </div>
                      <span className="font-mono font-bold">₹{item.line_total_rupees}</span>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-5">
                <h2 className="font-display text-base font-bold">Lifecycle Timeline</h2>
                <div className="mt-3 space-y-2.5">
                  {tracking.events.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-xl border border-[#E7E0D6] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span>{ev.status}</span>
                        <span className="font-mono text-[11px] text-[#57534E]">
                          {new Date(ev.occurred_at).toLocaleTimeString()}
                        </span>
                      </div>
                      {ev.note && <p className="mt-0.5 text-[#57534E]">{ev.note}</p>}
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            {/* Immutable Safety Passport Snapshot */}
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-display text-base font-bold">
                  <ShieldCheck className="h-4 w-4 text-[#166534]" />
                  Verified Order Safety Passport Snapshot
                </h2>
                <span className="font-mono text-xs text-[#57534E]">
                  {String(tracking.order.safety_passport_snapshot?.passportId ?? 'CSP-VERIFIED')}
                </span>
              </div>
              <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-[#F7F3EC] p-3 font-mono text-[11px] text-[#1C1917]">
                {JSON.stringify(tracking.order.safety_passport_snapshot, null, 2)}
              </pre>
            </Card>
          </div>
        ) : null}
      </main>
    </div>
  );
}
