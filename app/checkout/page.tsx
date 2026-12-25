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
import { Button, Card, Input, StatusPill } from '@/components/ui/primitives';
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
        if (json.error_code === 'CART_CHANGED' || json.error_code === 'CONFIRMATION_EXPIRED') {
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
    if (!stage2Challenge || !stage2AckChecked) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmation_id: stage2Challenge.stage2_confirmation_id,
          second_confirmation_id: stage2Challenge.stage2_confirmation_id,
          confirm_high_value: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.message ?? 'Stage-2 confirmation failed.');
        setStage2Challenge(null);
        if (json.error_code === 'CART_CHANGED' || json.error_code === 'CONFIRMATION_EXPIRED') {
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
    <div className="min-h-screen bg-[#FFFBF5]">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-4">
          <Link
            href="/cart"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] hover:text-[#EA580C]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Cart
          </Link>
        </div>

        <h1 className="mb-6 font-display text-2xl font-extrabold text-[#1C1917]">
          Order Preview & Cryptographic Confirmation
        </h1>

        {error && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FECDD3] bg-[#FFE4E6] px-4 py-3 text-xs font-medium text-[#9F1239]"
          >
            <span>{error}</span>
            <div className="flex gap-2">
              {needsBudgetApproval && (
                <Button
                  size="sm"
                  onClick={() => loadPreview({ approveBudgetOverride: true })}
                >
                  Approve Budget Increase & Preview
                </Button>
              )}
              {staleError && (
                <Button size="sm" onClick={() => loadPreview()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh Safety Passport
                </Button>
              )}
            </div>
          </div>
        )}

        {loading ? (
          <Card className="p-8 text-center text-sm text-[#57534E]">
            Validating cart and generating cryptographic confirmation receipt...
          </Card>
        ) : preview ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <Card className="p-5">
                <div className="flex items-center justify-between border-b border-[#F3EDE4] pb-3">
                  <div>
                    <p className="font-mono text-xs text-[#57534E]">
                      {preview.restaurant.id} • {preview.delivery_city}
                    </p>
                    <h2 className="font-display text-lg font-bold">
                      {preview.restaurant.name}
                    </h2>
                  </div>
                  <StatusPill tone="accent">Simulated Sandbox Order</StatusPill>
                </div>

                <div className="mt-4 space-y-2">
                  {preview.items.map((item) => (
                    <div
                      key={item.dish_id}
                      className="flex items-center justify-between rounded-xl bg-[#F7F3EC] px-3 py-2 text-xs"
                    >
                      <span>
                        <strong className="font-semibold">
                          {item.quantity} × {item.dish_name}
                        </strong>{' '}
                        <span className="font-mono text-[#57534E]">({item.dish_id})</span>
                      </span>
                      <span className="font-mono font-bold">₹{item.line_total_rupees}</span>
                    </div>
                  ))}
                </div>

                <div className="mt-4 space-y-1.5 border-t border-[#F3EDE4] pt-3 text-xs">
                  <div className="flex justify-between text-[#57534E]">
                    <span>Subtotal</span>
                    <span className="font-mono">₹{preview.subtotal_rupees}</span>
                  </div>
                  <div className="flex justify-between text-[#57534E]">
                    <span>Hidden / Delivery Fees</span>
                    <span className="font-mono">₹0</span>
                  </div>
                  <div className="flex justify-between text-base font-extrabold text-[#1C1917]">
                    <span>Total Payable (Simulated)</span>
                    <span className="font-mono">₹{preview.total_rupees}</span>
                  </div>
                </div>

                <div className="mt-4 rounded-xl bg-[#F7F3EC] p-3">
                  <label
                    htmlFor="checkout-address"
                    className="mb-1.5 block text-xs font-semibold"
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
                disabled={submitting}
                onClick={handleStage1Confirm}
              >
                <ShieldCheck className="h-4 w-4" />
                {submitting
                  ? 'Confirming...'
                  : preview.requires_second_confirm
                    ? `Proceed to Stage-2 High-Value Verification (₹${preview.total_rupees})`
                    : `Confirm Simulated Order (₹${preview.total_rupees})`}
              </Button>

              <p className="text-center text-[11px] text-[#57534E]">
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          >
            <Card className="w-full max-w-md border-[#FDE68A] bg-white p-6 shadow-xl">
              <div className="flex items-center gap-2 text-[#92400E]">
                <AlertTriangle className="h-5 w-5" />
                <h2 id="high-value-modal-title" className="font-display text-lg font-bold">
                  High-Value Order Confirmation (&gt; ₹2,000)
                </h2>
              </div>

              <p className="mt-3 text-sm text-[#57534E]">
                Your order total of{' '}
                <strong className="font-mono text-[#1C1917]">
                  ₹{stage2Challenge.total_rupees}
                </strong>{' '}
                exceeds Twiggy Genie&apos;s ₹2,000 safety threshold
                {stage2Challenge.budget_limit_rupees != null &&
                stage2Challenge.budget_excess_rupees != null &&
                stage2Challenge.budget_excess_rupees > 0 ? (
                  <>
                    {' '}
                    and is{' '}
                    <strong className="font-mono text-[#9A3412]">
                      ₹{stage2Challenge.budget_excess_rupees} over
                    </strong>{' '}
                    your ₹{stage2Challenge.budget_limit_rupees} budget
                  </>
                ) : null}
                . Backend enforcement requires a dedicated second confirmation stage before placing
                this order.
              </p>

              <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E7E0D6] bg-[#FFFBF5] p-3 text-xs font-medium text-[#1C1917]">
                <input
                  type="checkbox"
                  checked={stage2AckChecked}
                  onChange={(e) => setStage2AckChecked(e.target.checked)}
                  className="mt-0.5 accent-[#EA580C]"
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
                  <CheckCircle2 className="h-4 w-4" />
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
