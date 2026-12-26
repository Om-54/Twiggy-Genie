'use client';

import React from 'react';
import Image from 'next/image';
import {
  CheckCircle2,
  Clock,
  Flame,
  Lock,
  MessageSquare,
  Sparkles,
  Star,
} from 'lucide-react';
import { SafetyPassportBadge } from '@/components/safety-passport/SafetyPassportBadge';
import { DietaryMark } from '@/components/ui/DietaryMark';
import { resolveFoodPhoto } from '@/lib/commerce/food-images';
import type {
  RescueArchetype,
  SmartRescueAlternative,
  SmartRescueClarifyingQuestion,
  SmartRescueResult,
} from '@/lib/smart-rescue/types';

const TIER_LABELS: Record<SmartRescueResult['rescueTierUsed'], string> = {
  tier_a_numeric_only: 'Closest Budget & Speed Matches',
  tier_b_preference_pivot: 'Safe Kitchen Alternatives',
  none_possible: 'No Safe Match Available',
};

const ARCHETYPE_BADGE_STYLES: Record<RescueArchetype, string> = {
  budget_preserving: 'bg-[#E9F5EE] text-[#214E3A] border-[#214E3A]/20',
  fastest_eta: 'bg-[#FFF0E8] text-[#B84014] border-[#E85D2A]/25',
  balanced_knee: 'bg-[#F3B64C]/30 text-[#20251F] border-[#F3B64C]',
  safe_cuisine_substitute: 'bg-[#FFF0E8] text-[#B84014] border-[#E85D2A]/25',
};

function formatDeltaSummary(alt: SmartRescueAlternative): string {
  const parts: string[] = [];
  if (alt.tradeoff.budgetDeltaRupees > 0) {
    parts.push(`+₹${alt.tradeoff.budgetDeltaRupees}`);
  } else {
    parts.push('Within budget');
  }
  if (alt.tradeoff.etaDeltaMinutes > 0) {
    parts.push(`+${alt.tradeoff.etaDeltaMinutes}m ETA`);
  } else {
    parts.push('On time');
  }
  if (!alt.tradeoff.cuisineMatched) {
    parts.push(`${alt.cuisine}`);
  }
  return parts.join(' • ');
}

export interface SmartRescuePanelProps {
  rescue: SmartRescueResult;
  onSelectDish?: (dishId: string, restaurantId: string) => void;
  onUpdateFilter?: (
    reply: SmartRescueClarifyingQuestion['suggestedQuickReplies'][number]
  ) => void;
  busyDishId?: string | null;
  compact?: boolean;
  className?: string;
}

export function SmartRescuePanel({
  rescue,
  onSelectDish,
  onUpdateFilter,
  busyDishId = null,
  compact = false,
  className = '',
}: SmartRescuePanelProps) {
  const dishToRestaurantMap = new Map<string, string>(
    rescue.alternatives.map((alt) => [alt.dishId, alt.restaurantId])
  );

  return (
    <section
      aria-label="Genie Smart Rescue"
      className={`rounded-2xl border border-[#E5DFD5] border-l-4 border-l-[#F3B64C] bg-white p-4 text-[#20251F] shadow-xs ${className}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-[#E85D2A]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-[#20251F]">
              Genie Smart Rescue
            </h3>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#555952]">
            {rescue.triggerExplanation}
          </p>
        </div>

        <span className="rounded-full border border-[#F3B64C] bg-[#F3B64C]/25 px-2.5 py-0.5 text-[11px] font-bold text-[#20251F]">
          {TIER_LABELS[rescue.rescueTierUsed]}
        </span>
      </div>

      {/* Hard Constraints Lock Strip */}
      <div
        aria-label="Locked hard safety constraints"
        className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#20251F] px-3 py-2 text-xs text-[#FAF8F4]"
      >
        <div className="flex items-center gap-2 font-semibold">
          <Lock className="h-3.5 w-3.5 shrink-0 text-[#F3B64C]" aria-hidden="true" />
          <span>{rescue.hardConstraintsPreserved.lockedHardNote}</span>
        </div>
        <span className="font-mono text-[11px] text-[#FAF8F4]/75 tabular-nums">
          {rescue.totalSafeCandidatesEvaluated} safe • {rescue.dominatedEliminatedCount} dominated
          removed
        </span>
      </div>

      {/* Alternative Cards */}
      {rescue.alternatives.length > 0 ? (
        <div
          className={`mt-3 grid gap-3 ${
            compact
              ? 'grid-cols-1'
              : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
          }`}
        >
          {rescue.alternatives.map((alt, idx) => {
            const isBusy = busyDishId === alt.dishId;
            const canSelect = alt.safetyPassport.isOrderable && !isBusy;
            const photo = resolveFoodPhoto({
              dishName: alt.dishName,
              cuisine: alt.cuisine,
              vegType: alt.safetyPassport.vegType,
              seedIndex: idx,
            });

            return (
              <article
                key={alt.dishId}
                className="flex flex-col justify-between rounded-2xl border border-[#E5DFD5] bg-[#FAF8F4]/70 p-3.5 transition hover:border-[#D8D0C3] hover:bg-white"
              >
                <div>
                  {/* Archetype + Delta Pills */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold ${ARCHETYPE_BADGE_STYLES[alt.archetype]}`}
                    >
                      {alt.archetypeLabel}
                    </span>
                    <span className="rounded-full border border-[#F3B64C] bg-[#F3B64C]/25 px-2 py-0.5 font-mono text-[11px] font-bold text-[#20251F] tabular-nums">
                      {formatDeltaSummary(alt)}
                    </span>
                  </div>

                  {/* Thumbnail + Dish Metadata */}
                  <div className="mt-2.5 flex items-start gap-3">
                    <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-xl border border-[#E5DFD5] bg-[#EFEAE0]">
                      <Image
                        src={photo.src}
                        alt={photo.alt}
                        fill
                        sizes="80px"
                        className="object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <DietaryMark
                            vegType={alt.safetyPassport.vegType}
                            jainFriendly={alt.safetyPassport.jainFriendly}
                          />
                          <h4 className="truncate font-display text-sm font-bold text-[#20251F]">
                            {alt.dishName}
                          </h4>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-[#555952]">
                          {alt.dishId}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#555952]">
                        {alt.restaurantName} • {alt.cuisine}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2.5 font-mono text-xs tabular-nums text-[#20251F]">
                        <span className="font-bold">₹{alt.priceRupees}</span>
                        <span className="inline-flex items-center gap-1 text-[#555952]">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {alt.etaMinutes} min
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[#555952]">
                          <Star
                            className="h-3 w-3 fill-[#F3B64C] text-[#F3B64C]"
                            aria-hidden="true"
                          />
                          {alt.rating.toFixed(1)}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[#555952]">
                          <Flame className="h-3 w-3 text-[#E85D2A]" aria-hidden="true" />
                          {alt.spiceLevel}/5
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Explanation */}
                  <p className="mt-2.5 text-xs leading-relaxed text-[#555952]">
                    {alt.whySuggested}
                  </p>

                  {/* Embedded Compact SafetyPassportBadge */}
                  <div className="mt-2.5">
                    <SafetyPassportBadge passport={alt.safetyPassport} compact />
                  </div>
                </div>

                {/* Explicit Approval CTA */}
                <div className="mt-3 pt-1">
                  <button
                    type="button"
                    disabled={!canSelect}
                    onClick={() => onSelectDish?.(alt.dishId, alt.restaurantId)}
                    className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#C44517] px-3 text-xs font-bold text-white transition hover:bg-[#A4370F] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {isBusy
                      ? 'Adding...'
                      : alt.safetyPassport.isOrderable
                        ? `Add with Confirmation • ₹${alt.priceRupees}`
                        : 'Blocked by Safety Profile'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mt-3 rounded-xl border border-[#FECDD3] bg-[#FFE4E6] p-3 text-xs font-medium text-[#9F1239]">
          No open dish in {rescue.hardConstraintsPreserved.city} satisfies all locked hard safety
          constraints. Adjust your dietary or allergen profile only if safe to do so.
        </div>
      )}

      {/* 1 Focused Clarifying Question + Quick Replies */}
      {rescue.clarifyingQuestion ? (
        <div className="mt-3 rounded-xl border border-[#E5DFD5] bg-[#FAF8F4] p-3">
          <div className="flex items-start gap-2 text-xs">
            <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#E85D2A]" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-semibold text-[#20251F]">
                {rescue.clarifyingQuestion.question}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {rescue.clarifyingQuestion.suggestedQuickReplies.map((reply, index) => (
                  <button
                    key={`${reply.actionType}-${index}`}
                    type="button"
                    onClick={() => {
                      if (reply.actionType === 'select_alternative' && reply.dishId) {
                        const restaurantId = dishToRestaurantMap.get(reply.dishId) ?? '';
                        if (onSelectDish) {
                          onSelectDish(reply.dishId, restaurantId);
                          return;
                        }
                      }
                      onUpdateFilter?.(reply);
                    }}
                    className="inline-flex min-h-[36px] cursor-pointer items-center rounded-full border border-[#E85D2A]/25 bg-[#FFF0E8] px-3 py-1 text-xs font-semibold text-[#B84014] transition-colors hover:bg-[#FFE3D3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D2A]"
                  >
                    {reply.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <p className="mt-2.5 text-[11px] text-[#555952]">
        Explicit approval required — Smart Rescue never changes your cart or budget automatically.
      </p>
    </section>
  );
}
