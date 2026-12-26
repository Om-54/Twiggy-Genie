'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  FastForward,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import { DietaryMark } from '@/components/ui/DietaryMark';
import { Button, Card, SkeletonCard, StatusPill } from '@/components/ui/primitives';
import { formatOrderStatusLabel } from '@/lib/commerce/formatters';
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
  const progressPercent =
    currentStageIndex >= 0
      ? Math.round(((currentStageIndex + 1) / STAGES.length) * 100)
      : 0;

  const snapshot = tracking?.order.safety_passport_snapshot as
    | {
        passportId?: string;
        overallStatus?: string;
        passedChecks?: Array<{ id?: string; label?: string; summary?: string }>;
        warningChecks?: Array<{ id?: string; label?: string; summary?: string }>;
        checks?: Array<{ id?: string; label?: string; status?: string; summary?: string }>;
      }
    | undefined;

  const structuredChecks =
    snapshot?.checks ?? [
      ...(snapshot?.warningChecks ?? []).map((c) => ({ ...c, status: 'warn' })),
      ...(snapshot?.passedChecks ?? []).map((c) => ({ ...c, status: 'pass' })),
    ];

  return (
    <div className="min-h-screen bg-[#FAF8F4]">
      <AppHeader />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="mb-4">
          <Link
            href="/orders"
            className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#555952] hover:text-[#E85D2A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Orders
          </Link>
        </div>

        <div className="mb-6 flex items-center gap-2 rounded-2xl border border-[#F3B64C] bg-[#FFF5E2] px-4 py-3 text-xs font-semibold text-[#20251F]">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#B84014]" aria-hidden="true" />
          SIMULATED ORDER — DEMO MODE: Stages advance deterministically via timestamps with no real payment or courier dispatch.
        </div>

        {loading ? (
          <SkeletonCard />
        ) : error && !tracking ? (
          <Card className="border-[#FECDD3] bg-[#FFE4E6] p-6 text-sm font-medium text-[#9F1239]">
            {error}
          </Card>
        ) : tracking ? (
          <div className="space-y-6">
            <Card className="p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-display text-2xl font-extrabold text-[#20251F]">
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
                      {formatOrderStatusLabel(tracking.effectiveStatus)}
                    </StatusPill>
                  </div>
                  <p className="mt-1 text-sm text-[#555952]">
                    {tracking.order.restaurant_name} ({tracking.order.restaurant_id}) •{' '}
                    Delivering to{' '}
                    <span className="font-semibold text-[#20251F]">
                      {tracking.order.delivery_address} ({tracking.order.delivery_city})
                    </span>
                  </p>
                  <p className="mt-1.5 flex items-center gap-1.5 font-mono text-xs text-[#555952] tabular-nums">
                    <Clock className="h-3.5 w-3.5 text-[#E85D2A]" aria-hidden="true" />
                    Estimated arrival: {tracking.order.eta_minutes} min • Total ₹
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
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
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
                        <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
                        Simulate Next Stage
                      </Button>
                    )}
                </div>
              </div>

              {error && (
                <div className="mt-4 rounded-xl border border-[#FECDD3] bg-[#FFE4E6] px-3 py-2 text-xs text-[#9F1239]">
                  {error}
                </div>
              )}

              {/* Smooth Visual 5-Stage Progress Bar (strictly tied to backend effectiveStatus) */}
              {tracking.effectiveStatus === 'CANCELLED' ? (
                <div className="mt-6 rounded-xl border border-[#FECDD3] bg-[#FFE4E6] p-4 text-sm font-semibold text-[#9F1239]">
                  This simulated order was cancelled while eligible.
                </div>
              ) : (
                <div className="mt-6 space-y-3">
                  <div
                    role="progressbar"
                    aria-label="Order delivery progression"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progressPercent}
                    className="h-2 w-full overflow-hidden rounded-full bg-[#EFEAE0]"
                  >
                    <div
                      className="h-full rounded-full bg-[#214E3A] transition-all duration-500"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-5">
                    {STAGES.map((stage, idx) => {
                      const completed = idx <= currentStageIndex;
                      const active = idx === currentStageIndex;
                      return (
                        <div
                          key={stage}
                          className={`rounded-xl border p-3 text-xs transition ${
                            active
                              ? 'border-[#E85D2A] bg-[#FFF0E8] text-[#B84014]'
                              : completed
                                ? 'border-[#214E3A]/25 bg-[#E9F5EE] text-[#214E3A]'
                                : 'border-[#E5DFD5] bg-[#FAF8F4] text-[#555952]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-bold">
                            {active ? (
                              <span
                                className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[#E85D2A]"
                                aria-hidden="true"
                              />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            )}
                            <span>
                              {idx + 1}. {formatOrderStatusLabel(stage)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </Card>

            {/* Items & Event Timeline */}
            <div className="grid gap-6 md:grid-cols-2">
              <Card className="p-5">
                <h2 className="font-display text-base font-bold text-[#20251F]">
                  Order Items
                </h2>
                <div className="mt-3 space-y-2.5">
                  {tracking.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-xl bg-[#FAF8F4] px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <DietaryMark
                            vegType={item.veg_type}
                            jainFriendly={item.jain_friendly}
                          />
                          <p className="truncate font-bold text-[#20251F]">
                            {item.quantity} × {item.dish_name}
                          </p>
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-[#555952]">
                          {item.dish_id}
                        </p>
                      </div>
                      <span className="font-mono font-bold tabular-nums text-[#20251F]">
                        ₹{item.line_total_rupees}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-5">
                <h2 className="font-display text-base font-bold text-[#20251F]">
                  Delivery Milestones
                </h2>
                <div className="mt-3 space-y-2.5">
                  {tracking.events.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-xl border border-[#E5DFD5] bg-white px-3 py-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between font-bold text-[#20251F]">
                        <span>{formatOrderStatusLabel(ev.status)}</span>
                        <span className="font-mono text-[11px] font-normal text-[#555952]">
                          {new Date(ev.occurred_at).toLocaleTimeString()}
                        </span>
                      </div>
                      {ev.note && <p className="mt-1 text-[#555952]">{ev.note}</p>}
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            {/* Human-Readable Immutable Safety Passport Receipt (+ Optional Technical Toggle) */}
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEAE0] pb-3">
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#20251F]">
                  <ShieldCheck className="h-4 w-4 text-[#214E3A]" aria-hidden="true" />
                  Verified Safety Passport Receipt
                </h2>
                <span className="font-mono text-xs text-[#555952]">
                  {String(snapshot?.passportId ?? 'CSP-VERIFIED')}
                </span>
              </div>

              {structuredChecks.length > 0 ? (
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {structuredChecks.map((check, idx) => (
                    <li
                      key={check.id ?? idx}
                      className="flex items-start justify-between gap-2 rounded-xl border border-[#E5DFD5] bg-[#FAF8F4] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#20251F]">{check.label}</p>
                        <p className="mt-0.5 text-[#555952]">{check.summary}</p>
                      </div>
                      <StatusPill tone={check.status === 'warn' ? 'warn' : 'pass'}>
                        {check.status === 'warn' ? 'REVIEW' : 'PASS'}
                      </StatusPill>
                    </li>
                  ))}
                </ul>
              ) : null}

              <details className="mt-4 rounded-xl border border-[#E5DFD5] bg-[#FAF8F4] px-3 py-2 text-xs">
                <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-[#555952] hover:text-[#20251F]">
                  <span>View Technical Receipt Snapshot (JSON)</span>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </summary>
                <pre className="mt-2 max-h-60 overflow-auto rounded-lg bg-white p-3 font-mono text-[11px] text-[#20251F]">
                  {JSON.stringify(tracking.order.safety_passport_snapshot, null, 2)}
                </pre>
              </details>
            </Card>
          </div>
        ) : null}
      </main>
    </div>
  );
}
