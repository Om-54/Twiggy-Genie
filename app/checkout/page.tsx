'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import { CartSafetyPassportPanel } from '@/components/safety-passport';
import {
  Button,
  Card,
  Input,
  SkeletonCard,
  StatusPill,
} from '@/components/ui/primitives';
import type {
  OrderPreviewResponse,
  OrderTrackingResponse,
  SecondStageChallengeResponse,
} from '@/lib/commerce/types';

export default function CheckoutPage() {
  const router = useRouter();
  const [preview, setPreview] = useState<OrderPreviewResponse | null>(null);
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsBudgetApproval, setNeedsBudgetApproval] = useState(false);
  const [staleError, setStaleError] = useState(false);

  // Stage-2 high-value (> ₹2,000) modal state
  const [stage2Challenge, setStage2Challenge] =
    useState<SecondStageChallengeResponse | null>(null);
  const [stage2AckChecked, setStage2AckChecked] = useState(false);

  const loadPreview = useCallback(
    async (opts?: { customAddress?: string; approveBudgetOverride?: boolean }) => {
      setLoading(true);
      setError(null);
      setStaleError(false);
      setNeedsBudgetApproval(false);
      try {
        const res = await fetch('/api/orders/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(opts?.customAddress ? { delivery_address: opts.customAddress } : {}),
            ...(opts?.approveBudgetOverride ? { approve_budget_override: true } : {}),
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.ok) {
          setError(json.message ?? 'Unable to generate order preview.');
          if (json.error_code === 'BUDGET_EXCEEDED') {
            setNeedsBudgetApproval(true);
          }
          setPreview(null);
          return;
        }
        const p = json as OrderPreviewResponse;
        setPreview(p);
        setAddress((prev) => prev || p.delivery_address);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Preview request failed.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    fetch('/api/orders/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (!active) return;
        if (!ok || !json.ok) {
          setError(json.message ?? 'Unable to generate order preview.');
          if (json.error_code === 'BUDGET_EXCEEDED') {
            setNeedsBudgetApproval(true);
          }
          setPreview(null);
          return;
        }
        const p = json as OrderPreviewResponse;
        setPreview(p);
        setAddress((prev) => prev || p.delivery_address);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Preview request failed.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleStage1Confirm() {
    if (!preview) return;
    setSubmitting(true);
    setError(null);
    setStaleError(false);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmation_id: preview.confirmation_id,
        }),
      });
      const json = await res.json();

      if (res.status === 428 && json.status === 'SECOND_CONFIRMATION_REQUIRED') {
        setStage2Challenge(json as SecondStageChallengeResponse);
        setStage2AckChecked(false);
        return;
      }

      if (!res.ok || !json.ok) {
        setError(json.message ?? 'Order placement failed.');
        if (
          json.error_code === 'CART_CHANGED' ||
          json.error_code === 'CONFIRMATION_EXPIRED'
        ) {
          setStaleError(true);
        }
        return;
      }

      const placed = json as OrderTrackingResponse;
      router.push(`/orders/${encodeURIComponent(placed.order.id)}`);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStage2FinalConfirm() {
    if (!preview || !stage2Challenge || !stage2AckChecked) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmation_id: preview.confirmation_id,
          second_confirmation_id: stage2Challenge.stage2_confirmation_id,
          confirm_high_value: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.message ?? 'High-value verification failed.');
        setStage2Challenge(null);
        if (
          json.error_code === 'CART_CHANGED' ||
          json.error_code === 'CONFIRMATION_EXPIRED'
        ) {
          setStaleError(true);
        }
        return;
      }

      const placed = json as OrderTrackingResponse;
      router.push(`/orders/${encodeURIComponent(placed.order.id)}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF8F4]">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-4">
          <Link
            href="/cart"
            className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#555952] hover:text-[#E85D2A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Cart
          </Link>
        </div>

        <h1 className="mb-6 font-display text-2xl font-extrabold text-[#20251F] sm:text-3xl">
          Review &amp; Confirm Order
        </h1>

        {error && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FECDD3] bg-[#FFE4E6] px-4 py-3 text-xs font-semibold text-[#9F1239]"
          >
            <span>{error}</span>
            <div className="flex gap-2">
              {needsBudgetApproval && (
                <Button
                  size="sm"
                  onClick={() => loadPreview({ approveBudgetOverride: true })}
                >
                  Approve Budget Increase &amp; Preview
                </Button>
              )}
              {staleError && (
                <Button size="sm" onClick={() => loadPreview()}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Refresh Safety Passport
                </Button>
              )}
            </div>
          </div>
        )}

        {loading ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <SkeletonCard />
            </div>
            <div className="lg:col-span-5">
              <SkeletonCard />
            </div>
          </div>
        ) : preview ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <Card className="p-5">
                <div className="flex items-center justify-between border-b border-[#EFEAE0] pb-3">
                  <div>
                    <p className="font-mono text-xs text-[#555952]">
                      {preview.restaurant.id} • {preview.delivery_city}
                    </p>
                    <h2 className="font-display text-lg font-bold text-[#20251F]">
                      {preview.restaurant.name}
                    </h2>
                  </div>
                  <StatusPill tone="warn">Simulated Sandbox Order</StatusPill>
                </div>

                <div className="mt-4 space-y-2">
                  {preview.items.map((item) => (
                    <div
                      key={item.dish_id}
                      className="flex items-center justify-between rounded-xl bg-[#FAF8F4] px-3 py-2.5 text-xs"
                    >
                      <span>
                        <strong className="font-bold text-[#20251F]">
                          {item.quantity} × {item.dish_name}
                        </strong>{' '}
                        <span className="font-mono text-[#555952]">({item.dish_id})</span>
                      </span>
                      <span className="font-mono font-bold tabular-nums text-[#20251F]">
                        ₹{item.line_total_rupees}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-4 space-y-1.5 border-t border-[#EFEAE0] pt-3 text-xs">
                  <div className="flex justify-between text-[#555952]">
                    <span>Dish Subtotal</span>
                    <span className="font-mono tabular-nums">₹{preview.subtotal_rupees}</span>
                  </div>
                  <div className="flex justify-between text-[#214E3A] font-medium">
                    <span>Delivery &amp; Platform Fees</span>
                    <span className="font-mono tabular-nums">₹0</span>
                  </div>
                  <div className="flex justify-between pt-1 text-base font-extrabold text-[#20251F]">
                    <span>Total Payable (Simulated)</span>
                    <span className="font-mono tabular-nums">₹{preview.total_rupees}</span>
                  </div>
                </div>

                <div className="mt-4 rounded-xl bg-[#FAF8F4] p-3.5">
                  <label
                    htmlFor="checkout-address"
                    className="mb-1.5 block text-xs font-bold text-[#20251F]"
                  >
                    Delivery Address ({preview.delivery_city})
                  </label>
                  <div className="flex gap-2">
                    <Input
                      id="checkout-address"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => loadPreview({ customAddress: address })}
                    >
                      Update
                    </Button>
                  </div>
                </div>
              </Card>

              <Button
                size="lg"
                className="w-full"
                data-care-target="checkout-confirm"
                disabled={submitting}
                onClick={handleStage1Confirm}
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {submitting
                  ? 'Confirming...'
                  : preview.requires_second_confirm
                    ? `Proceed to Stage-2 High-Value Verification (₹${preview.total_rupees})`
                    : `Confirm Simulated Order (₹${preview.total_rupees})`}
              </Button>

              <p className="text-center text-[11px] text-[#555952]">
                {preview.simulated_notice}
              </p>
            </div>

            <div className="lg:col-span-5">
              <CartSafetyPassportPanel
                passport={preview.cart_safety_passport}
                onRefresh={() => loadPreview()}
              />
            </div>
          </div>
        ) : null}

        {/* Stage-2 High-Value Modal (> ₹2,000) */}
        {stage2Challenge && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="high-value-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#20251F]/55 p-4 backdrop-blur-[2px] animate-fade-in"
          >
            <Card className="w-full max-w-md border-[#F3B64C] bg-white p-6 shadow-2xl animate-slide-up">
              <div className="flex items-center gap-2 text-[#B84014]">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                <h2 id="high-value-modal-title" className="font-display text-lg font-bold text-[#20251F]">
                  High-Value Order Confirmation (&gt; ₹2,000)
                </h2>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-[#555952]">
                Your order total of{' '}
                <strong className="font-mono text-[#20251F]">
                  ₹{stage2Challenge.total_rupees}
                </strong>{' '}
                exceeds ₹2,000
                {stage2Challenge.budget_limit_rupees != null &&
                stage2Challenge.budget_excess_rupees != null &&
                stage2Challenge.budget_excess_rupees > 0 ? (
                  <>
                    {' '}
                    and is{' '}
                    <strong className="font-mono text-[#B84014]">
                      ₹{stage2Challenge.budget_excess_rupees} over
                    </strong>{' '}
                    your ₹{stage2Challenge.budget_limit_rupees} budget
                  </>
                ) : null}
                . Please double-check and confirm before placing this simulated order.
              </p>

              <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E5DFD5] bg-[#FAF8F4] p-3 text-xs font-semibold text-[#20251F]">
                <input
                  type="checkbox"
                  checked={stage2AckChecked}
                  onChange={(e) => setStage2AckChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#E85D2A]"
                />
                <span>
                  I explicitly confirm placing this ₹{stage2Challenge.total_rupees} simulated order.
                </span>
              </label>

              <div className="mt-5 flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setStage2Challenge(null)}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button
                  disabled={!stage2AckChecked || submitting}
                  onClick={handleStage2FinalConfirm}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {submitting ? 'Placing...' : 'Final Confirm Order'}
                </Button>
              </div>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}
