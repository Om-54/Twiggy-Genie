'use client';

import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  CROSS_CONTAMINATION_NOTICE,
  HIGH_VALUE_THRESHOLD_RUPEES,
} from '@/lib/safety-passport/constants';
import type {
  CartSafetyPassport,
  SafetyCheckItem,
  SafetyCheckStatus,
} from '@/lib/safety-passport/types';

const STATUS_META: Record<
  SafetyCheckStatus,
  { label: string; pillClass: string }
> = {
  pass: {
    label: 'PASS',
    pillClass: 'bg-[#E9F5EE] text-[#214E3A] border-[#214E3A]/20',
  },
  warn: {
    label: 'REVIEW',
    pillClass: 'bg-[#F3B64C]/25 text-[#20251F] border-[#F3B64C]',
  },
  fail: {
    label: 'BLOCKED',
    pillClass: 'bg-[#FFE4E6] text-[#9F1239] border-[#FECDD3]',
  },
  unknown: {
    label: 'UNKNOWN',
    pillClass: 'bg-[#EFEAE0] text-[#20251F] border-[#D8D0C3]',
  },
};

function CheckIcon({ status }: { status: SafetyCheckStatus }) {
  switch (status) {
    case 'pass':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'warn':
      return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'fail':
      return <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'unknown':
      return <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
}

export interface CartSafetyPassportPanelProps {
  passport: CartSafetyPassport;
  onRefresh?: () => void;
  onPreviewOrder?: () => void;
  loading?: boolean;
  className?: string;
}

export function CartSafetyPassportPanel({
  passport,
  onRefresh,
  onPreviewOrder,
  loading = false,
  className = '',
}: CartSafetyPassportPanelProps) {
  const overallMeta = STATUS_META[passport.overallStatus];

  const budgetLimit = passport.budgetLimitRupees;
  const budgetRatio =
    budgetLimit && budgetLimit > 0
      ? Math.min(100, Math.round((passport.totalRupees / budgetLimit) * 100))
      : 0;
  const isOverBudget =
    passport.budgetDeltaRupees !== null && passport.budgetDeltaRupees > 0;

  const prioritizedChecks: SafetyCheckItem[] = [
    ...passport.failedChecks,
    ...passport.warningChecks,
    ...passport.passedChecks,
  ];

  return (
    <section
      aria-label="Cart Safety Passport"
      className={`rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-2xs ${className}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
        <div>
          <div className="flex items-center gap-1.5">
            {passport.overallStatus === 'fail' ? (
              <ShieldAlert className="h-4 w-4 text-[#9F1239]" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-[#166534]" aria-hidden="true" />
            )}
            <h3 className="text-sm font-bold text-foreground">Cart Safety Passport</h3>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
            <span>{passport.passportId}</span>
            <span>•</span>
            <span>v{passport.staleness.cartVersion}</span>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${overallMeta.pillClass}`}
        >
          <CheckIcon status={passport.overallStatus} />
          <span>{overallMeta.label}</span>
        </span>
      </div>

      {/* Restaurant Lock */}
      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {passport.restaurantName && passport.restaurantId ? (
            <>
              <span>{passport.restaurantName}</span>
              <span className="font-mono text-[11px] text-muted-foreground">
                ({passport.restaurantId})
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">No kitchen locked (cart empty)</span>
          )}
        </span>
        {passport.itemCount > 0 ? (
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            {passport.totalQuantity} item{passport.totalQuantity === 1 ? '' : 's'}
          </span>
        ) : null}
      </div>

      {/* Staleness Alert Banner */}
      {passport.staleness.isStale ? (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-[#FECDD3] bg-[#FFE4E6] p-3 text-xs text-[#9F1239]"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-bold">Safety Passport is Stale — Refresh Required</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {passport.staleness.staleReasons.map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
            </div>
            {onRefresh ? (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-[#9F1239] border border-[#FECDD3] hover:bg-[#FFF1F2] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* High-Value Second Confirmation Alert (> ₹2,000) */}
      {passport.requiresSecondConfirm ? (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] p-3 text-xs text-[#92400E]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-bold">
              High-Value Order (&gt; ₹{HIGH_VALUE_THRESHOLD_RUPEES.toLocaleString('en-IN')}) —
              Two-Stage Confirmation Required
            </p>
            <p className="mt-0.5">
              Cart total ₹{passport.totalRupees.toLocaleString('en-IN')} exceeds ₹
              {HIGH_VALUE_THRESHOLD_RUPEES.toLocaleString('en-IN')}. Checkout will require explicit
              second-step verification.
            </p>
          </div>
        </div>
      ) : null}

      {/* Totals & ETA Summary */}
      <div className="mt-3 rounded-xl border border-border bg-surface/60 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Order Total</span>
          <div className="text-right">
            <span className="font-mono text-xl font-bold tabular-nums text-foreground">
              ₹{passport.totalRupees.toLocaleString('en-IN')}
            </span>
            <p className="text-[11px] font-medium text-[#166534]">
              ₹0 delivery fee • Zero hidden fees
            </p>
          </div>
        </div>

        {budgetLimit !== null ? (
          <div className="mt-2.5 border-t border-border pt-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                Budget Limit:{' '}
                <span className="font-mono tabular-nums">
                  ₹{budgetLimit.toLocaleString('en-IN')}
                </span>
              </span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  isOverBudget ? 'text-[#92400E]' : 'text-[#166534]'
                }`}
              >
                {isOverBudget && passport.budgetDeltaRupees !== null
                  ? `+₹${passport.budgetDeltaRupees.toLocaleString('en-IN')} over budget`
                  : `Within ₹${budgetLimit.toLocaleString('en-IN')} budget`}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Cart total against budget"
              aria-valuemin={0}
              aria-valuemax={budgetLimit}
              aria-valuenow={passport.totalRupees}
              className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-border"
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isOverBudget ? 'bg-[#F3B64C]' : 'bg-[#214E3A]'
                }`}
                style={{ width: `${budgetRatio}%` }}
              />
            </div>
          </div>
        ) : null}

        {passport.itemCount > 0 ? (
          <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2 text-xs">
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Estimated Delivery ETA
            </span>
            <span className="font-mono font-semibold tabular-nums text-foreground">
              {passport.maxItemEtaMinutes} min
              {passport.targetEtaMinutes !== null && passport.etaDeltaMinutes !== null ? (
                <span
                  className={`ml-1.5 text-[11px] ${
                    passport.etaDeltaMinutes > 0 ? 'text-[#92400E]' : 'text-[#166534]'
                  }`}
                >
                  (
                  {passport.etaDeltaMinutes > 0
                    ? `+${passport.etaDeltaMinutes}m vs ${passport.targetEtaMinutes}m`
                    : `≤ ${passport.targetEtaMinutes}m`}
                  )
                </span>
              ) : null}
            </span>
          </div>
        ) : null}
      </div>

      {/* Checks Checklist */}
      {prioritizedChecks.length > 0 ? (
        <ul className="mt-3 space-y-1.5" aria-label="Cart Safety checks">
          {prioritizedChecks.map((check) => {
            const meta = STATUS_META[check.status];
            return (
              <li
                key={check.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-border bg-card px-2.5 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <span className="font-semibold text-foreground">{check.label}</span>
                  <p className="mt-0.5 text-muted-foreground">{check.summary}</p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.pillClass}`}
                >
                  <CheckIcon status={check.status} />
                  {meta.label}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}

      {/* Actions */}
      {onRefresh || onPreviewOrder ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh Passport
            </button>
          ) : null}
          {onPreviewOrder ? (
            <button
              type="button"
              onClick={onPreviewOrder}
              disabled={!passport.isCheckoutAllowed || loading}
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              Review &amp; Preview Order
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Mandatory Cross-Contamination Notice */}
      <p className="mt-3 rounded-xl border border-border bg-surface/60 p-2.5 text-[11px] leading-relaxed text-muted-foreground">
        {passport.crossContaminationNotice || CROSS_CONTAMINATION_NOTICE}
      </p>
    </section>
  );
}
