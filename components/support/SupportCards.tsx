'use client';

import React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wallet,
} from 'lucide-react';
import type { SupportCardPayload } from '@/lib/support/types';

export function SupportCards({
  cards,
  onNavigate,
}: {
  cards: SupportCardPayload[];
  onNavigate?: () => void;
}) {
  if (!cards || cards.length === 0) return null;

  return (
    <div className="mt-2.5 space-y-2">
      {cards.map((card, index) => {
        if (card.type === 'order_status') {
          return (
            <div
              key={`ord-${card.orderId}-${index}`}
              className="rounded-2xl border border-[#E5DFD5] bg-[#FAF8F4] p-3 text-xs text-[#20251F]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#214E3A]">
                  <Bike className="h-3.5 w-3.5" aria-hidden="true" />
                  {card.orderId}
                </span>
                <span className="rounded-full bg-[#E9F5EE] px-2 py-0.5 text-[10px] font-bold text-[#214E3A]">
                  {card.statusLabel}
                </span>
              </div>
              <p className="mt-1 font-semibold">{card.restaurantName}</p>
              <p className="mt-0.5 font-mono text-[11px] text-[#555952] tabular-nums">
                Total ₹{card.totalRupees}
                {card.etaMinutes !== null ? ` • Est. ${card.etaMinutes} min` : ''}
              </p>
              <p className="mt-1 text-[11px] text-[#555952]">
                {card.isSimulated ? 'Simulated order' : 'Order'} •{' '}
                {card.cancellable
                  ? 'Still eligible to cancel on tracking page'
                  : 'Cancellation closed at current stage'}
              </p>
              <Link
                href={`/orders/${encodeURIComponent(card.orderId)}`}
                onClick={onNavigate}
                className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#C44517] hover:underline"
              >
                Open Live Tracking
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
          );
        }

        if (card.type === 'budget_assistance') {
          const over = card.approvedBudgetRupees !== null && card.deltaRupees > 0;
          return (
            <div
              key={`budget-${index}`}
              className="rounded-2xl border border-[#E5DFD5] bg-[#FAF8F4] p-3 text-xs text-[#20251F]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold">
                  <Wallet className="h-3.5 w-3.5 text-[#C44517]" aria-hidden="true" />
                  Cart Budget Summary
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    over
                      ? 'bg-[#FFE4E6] text-[#9F1239]'
                      : 'bg-[#E9F5EE] text-[#214E3A]'
                  }`}
                >
                  {over ? `+₹${card.deltaRupees} over budget` : 'Within budget'}
                </span>
              </div>
              <p className="mt-1.5 font-mono text-[11px] text-[#555952] tabular-nums">
                Cart: ₹{card.cartTotalRupees} ({card.itemCount} item{card.itemCount === 1 ? '' : 's'})
                {card.approvedBudgetRupees !== null
                  ? ` • Limit ₹${card.approvedBudgetRupees}`
                  : ' • No limit set'}
              </p>
              {card.restaurantName && (
                <p className="mt-0.5 text-[11px] text-[#555952]">
                  Kitchen: {card.restaurantName} • ₹0 hidden fees
                </p>
              )}
              <Link
                href="/cart"
                onClick={onNavigate}
                className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#C44517] hover:underline"
              >
                Review Cart
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
          );
        }

        if (card.type === 'account_assistance') {
          return (
            <div
              key={`acct-${index}`}
              className="rounded-2xl border border-[#E5DFD5] bg-[#FAF8F4] p-3 text-xs text-[#20251F]"
            >
              <div className="flex items-center gap-1.5 font-bold text-[#214E3A]">
                <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                Account Preferences
              </div>
              <p className="mt-1 text-[11px] text-[#555952]">
                {card.city} • {card.diet}
                {card.defaultBudget ? ` • Budget ₹${card.defaultBudget}` : ''}
              </p>
              <p className="mt-0.5 text-[11px] text-[#555952]">
                Excluded allergens:{' '}
                {card.allergens.length > 0 ? card.allergens.join(', ') : 'None configured'}
              </p>
              <div className="mt-2 flex flex-wrap gap-3">
                <Link
                  href="/profile"
                  onClick={onNavigate}
                  className="text-xs font-bold text-[#C44517] hover:underline"
                >
                  Edit Profile &rarr;
                </Link>
                <Link
                  href="/orders"
                  onClick={onNavigate}
                  className="text-xs font-bold text-[#214E3A] hover:underline"
                >
                  Order History &rarr;
                </Link>
              </div>
            </div>
          );
        }

        if (card.type === 'food_safety') {
          return (
            <div
              key={`safety-${index}`}
              className={`rounded-2xl border p-3 text-xs text-[#20251F] ${
                card.blocked
                  ? 'border-[#FECDD3] bg-[#FFF5F6]'
                  : 'border-[#214E3A]/20 bg-[#F3FAF6]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold">
                  {card.blocked ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-[#9F1239]" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 text-[#214E3A]" aria-hidden="true" />
                  )}
                  {card.title}
                </span>
              </div>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-[#555952]">
                {card.reasons.map((r, rIdx) => (
                  <li key={rIdx}>{r}</li>
                ))}
              </ul>
              <p className="mt-1.5 text-[10px] text-[#555952]">{card.disclaimer}</p>
            </div>
          );
        }

        if (card.type === 'smart_rescue') {
          return (
            <div
              key={`rescue-${index}`}
              className="rounded-2xl border border-[#F3B64C] bg-[#FFFBF2] p-3 text-xs text-[#20251F]"
            >
              <div className="flex items-center gap-1.5 font-bold">
                <Sparkles className="h-3.5 w-3.5 text-[#C44517]" aria-hidden="true" />
                Smart Rescue Alternatives
              </div>
              <p className="mt-1 text-[11px] text-[#555952]">{card.reason}</p>
              <div className="mt-2 space-y-1.5">
                {card.candidates.map((c) => (
                  <div
                    key={c.dishId}
                    className="rounded-xl border border-[#E5DFD5] bg-white px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span>{c.dishName}</span>
                      <span className="font-mono tabular-nums">₹{c.priceRupees}</span>
                    </div>
                    <p className="text-[11px] text-[#555952]">
                      {c.restaurantName} • {c.etaMinutes} min • {c.deltaSummary}
                    </p>
                  </div>
                ))}
              </div>
              <Link
                href="/genie"
                onClick={onNavigate}
                className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#C44517] hover:underline"
              >
                Explore safely in Genie
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
          );
        }

        if (card.type === 'genie_handoff') {
          return (
            <div
              key={`handoff-${index}`}
              className="rounded-2xl border border-[#214E3A]/25 bg-[#F3FAF6] p-3 text-xs text-[#20251F]"
            >
              <div className="flex items-center gap-1.5 font-bold text-[#214E3A]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Continue in Genie Ordering
              </div>
              <p className="mt-1 text-[11px] text-[#555952]">
                Draft: &ldquo;{card.draftQuery}&rdquo;
              </p>
              <p className="mt-0.5 text-[10px] text-[#555952]">{card.note}</p>
              <Link
                href={`/genie?draft=${encodeURIComponent(card.draftQuery)}`}
                onClick={onNavigate}
                className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#214E3A] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#163628]"
              >
                Open Genie with Request
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
