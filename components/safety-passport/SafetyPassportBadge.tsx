'use client';

import React, { useId, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  HelpCircle,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { CROSS_CONTAMINATION_NOTICE } from '@/lib/safety-passport/constants';
import type {
  SafetyCheckItem,
  SafetyCheckStatus,
  SafetyPassport,
} from '@/lib/safety-passport/types';

const STATUS_CONFIG: Record<
  SafetyCheckStatus,
  {
    label: string;
    pillClass: string;
    borderClass: string;
  }
> = {
  pass: {
    label: 'PASS',
    pillClass: 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]',
    borderClass: 'border-[#BBF7D0]',
  },
  warn: {
    label: 'WARN',
    pillClass: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
    borderClass: 'border-[#FDE68A]',
  },
  fail: {
    label: 'FAIL',
    pillClass: 'bg-[#FFE4E6] text-[#9F1239] border-[#FECDD3]',
    borderClass: 'border-[#FECDD3]',
  },
  unknown: {
    label: 'UNKNOWN',
    pillClass: 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]',
    borderClass: 'border-[#CBD5E1]',
  },
};

function StatusIcon({
  status,
  className = 'h-3.5 w-3.5 shrink-0',
}: {
  status: SafetyCheckStatus;
  className?: string;
}) {
  switch (status) {
    case 'pass':
      return <CheckCircle2 className={className} aria-hidden="true" />;
    case 'warn':
      return <AlertTriangle className={className} aria-hidden="true" />;
    case 'fail':
      return <XCircle className={className} aria-hidden="true" />;
    case 'unknown':
      return <HelpCircle className={className} aria-hidden="true" />;
  }
}

export interface SafetyPassportCardProps {
  passport: SafetyPassport;
  id?: string;
  className?: string;
}

export function SafetyPassportCard({
  passport,
  id,
  className = '',
}: SafetyPassportCardProps) {
  const statusMeta = STATUS_CONFIG[passport.overallStatus];
  const primaryLimitation =
    passport.dataLimitations[0] ?? CROSS_CONTAMINATION_NOTICE;
  const extraLimitations = passport.dataLimitations.slice(1);

  return (
    <div
      id={id}
      className={`rounded-xl border border-border bg-surface/70 p-3 text-xs text-foreground ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-semibold text-foreground">
            {passport.overallStatus === 'fail' ? (
              <ShieldAlert className="h-4 w-4 text-[#9F1239]" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-[#166534]" aria-hidden="true" />
            )}
            Safety Passport Receipt
          </span>
          <span className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[11px] text-foreground">
            {passport.passportId}
          </span>
          <span className="rounded-md bg-card px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground border border-border">
            v{passport.staleness.cartVersion}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.pillClass}`}
          >
            <StatusIcon status={passport.overallStatus} className="h-3 w-3" />
            {statusMeta.label}
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
              passport.staleness.isStale
                ? 'bg-[#FFE4E6] text-[#9F1239] border-[#FECDD3]'
                : 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]'
            }`}
          >
            {passport.staleness.isStale ? 'Stale — Refresh Required' : 'Fresh'}
          </span>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-[11px] tabular-nums">
        <span>
          ₹{passport.unitPriceRupees} × {passport.quantity} ={' '}
          <strong className="text-foreground">₹{passport.lineTotalRupees}</strong>{' '}
          <span className="text-muted-foreground">(₹0 delivery fee)</span>
        </span>
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <Clock className="h-3 w-3" aria-hidden="true" />
          {passport.eta.prepMinutes}m prep + {passport.eta.travelMinutes}m travel (
          {passport.eta.distanceKm} km) + {passport.eta.dispatchBufferMinutes}m ={' '}
          <strong className="text-foreground">{passport.eta.totalEtaMinutes} min</strong>
        </span>
      </div>

      <ul className="mt-2.5 space-y-1.5" aria-label="Safety Passport checks">
        {passport.checks.map((check: SafetyCheckItem) => {
          const itemStyle = STATUS_CONFIG[check.status];
          return (
            <li
              key={check.id}
              className="flex items-start justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-2"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-foreground">{check.label}</span>
                  <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    {check.hardConstraint ? 'Hard Rule' : 'Flexible'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-foreground">{check.summary}</p>
                {check.detail ? (
                  <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                    {check.detail}
                  </p>
                ) : null}
              </div>

              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${itemStyle.pillClass}`}
              >
                <StatusIcon status={check.status} className="h-3 w-3" />
                {itemStyle.label}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="mt-2.5 rounded-lg border border-border bg-card px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
        <p className="font-medium text-foreground">Data Scope &amp; Safety Notice</p>
        <p className="mt-0.5">{primaryLimitation}</p>
        {extraLimitations.map((limitation, index) => (
          <p key={index} className="mt-0.5">
            {limitation}
          </p>
        ))}
      </div>
    </div>
  );
}

export interface SafetyPassportBadgeProps {
  passport: SafetyPassport;
  defaultExpanded?: boolean;
  compact?: boolean;
  className?: string;
}

export function SafetyPassportBadge({
  passport,
  defaultExpanded = false,
  compact = false,
  className = '',
}: SafetyPassportBadgeProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const detailsId = useId();
  const statusMeta = STATUS_CONFIG[passport.overallStatus];

  const displayPrice =
    passport.quantity > 1 ? passport.lineTotalRupees : passport.unitPriceRupees;

  return (
    <div
      className={`rounded-xl border bg-card p-2.5 text-card-foreground ${statusMeta.borderClass} ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.pillClass}`}
          >
            <StatusIcon status={passport.overallStatus} className="h-3.5 w-3.5" />
            <span>{statusMeta.label}</span>
          </span>

          <span className="text-xs font-medium text-foreground">
            {passport.allergenEvaluation.headline}
          </span>

          {!compact ? (
            <span className="font-mono text-[11px] text-muted-foreground">
              {passport.dishId}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
            ₹{displayPrice}
          </span>
          <span className="text-muted-foreground" aria-hidden="true">
            •
          </span>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {passport.eta.totalEtaMinutes} min
          </span>

          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <span>Safety Passport</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {expanded ? <SafetyPassportCard id={detailsId} passport={passport} className="mt-2.5" /> : null}
    </div>
  );
}
