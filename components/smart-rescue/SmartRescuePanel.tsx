'use client';

import React from 'react';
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
import type {
  RescueArchetype,
  SmartRescueAlternative,
  SmartRescueClarifyingQuestion,
  SmartRescueResult,
} from '@/lib/smart-rescue/types';

const TIER_LABELS: Record<SmartRescueResult['rescueTierUsed'], string> = {
  tier_a_numeric_only: 'Tier A • Numeric Pareto Trade-offs',
  tier_b_preference_pivot: 'Tier B • Safe Cuisine / Spice Pivot',
  none_possible: 'No Safe Match Available',
};

const ARCHETYPE_BADGE_STYLES: Record<RescueArchetype, string> = {
  budget_preserving: 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]',
  fastest_eta: 'bg-[#FFF0E5] text-[#9A3412] border-[#FED7AA]',
  balanced_knee: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  safe_cuisine_substitute: 'bg-[#FFF0E5] text-[#9A3412] border-[#FED7AA]',
};

function formatDeltaSummary(alt: SmartRescueAlternative): string {
  const parts: string[] = [];
  if (alt.tradeoff.budgetDeltaRupees > 0) {
    parts.push(`+₹${alt.tradeoff.budgetDeltaRupees}`);
  } else {
    parts.push('+₹0');
  }
  if (alt.tradeoff.etaDeltaMinutes > 0) {
    parts.push(`+${alt.tradeoff.etaDeltaMinutes} min`);
  } else {
    parts.push('+0 min');
  }
  if (!alt.tradeoff.cuisineMatched) {
    parts.push(`${alt.cuisine} pivot`);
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
  className?: string;
}

export function SmartRescuePanel({
  rescue,
  onSelectDish,
  onUpdateFilter,
  busyDishId = null,
  className = '',
}: SmartRescuePanelProps) {
  const dishToRestaurantMap = new Map<string, string>(
    rescue.alternatives.map((alt) => [alt.dishId, alt.restaurantId])
  );

  return (
    <section
      aria-label="Genie Smart Rescue"
      className={`rounded-2xl border border-[#FED7AA] bg-card p-4 text-card-foreground shadow-2xs ${className}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            <h3 className="text-sm font-bold text-foreground">Genie Smart Rescue</h3>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {rescue.triggerExplanation}
          </p>
        </div>

        <span className="rounded-full border border-[#FED7AA] bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-accent-foreground">
          {TIER_LABELS[rescue.rescueTierUsed]}
        </span>
      </div>

      {/* Hard Constraints Lock Strip */}
      <div
        aria-label="Locked hard safety constraints"
        className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-foreground px-3 py-2 text-xs text-background"
      >
        <div className="flex items-center gap-2 font-medium">
          <Lock className="h-3.5 w-3.5 shrink-0 text-[#FB7185]" aria-hidden="true" />
          <span>{rescue.hardConstraintsPreserved.lockedHardNote}</span>
        </div>
        <span className="font-mono text-[11px] opacity-85 tabular-nums">
          {rescue.totalSafeCandidatesEvaluated} safe • {rescue.dominatedEliminatedCount} dominated
          removed
        </span>
      </div>

      {/* Alternative Cards */}
      {rescue.alternatives.length > 0 ? (
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rescue.alternatives.map((alt) => {
            const isBusy = busyDishId === alt.dishId;
            const canSelect = alt.safetyPassport.isOrderable && !isBusy;

            return (
              <article
                key={alt.dishId}
                className="flex flex-col justify-between rounded-2xl border border-border bg-surface/50 p-3.5"
              >
                <div>
                  {/* Archetype + Delta Pills */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${ARCHETYPE_BADGE_STYLES[alt.archetype]}`}
                    >
                      {alt.archetypeLabel}
                    </span>
                    <span className="rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#92400E] tabular-nums">
                      {formatDeltaSummary(alt)}
                    </span>
                  </div>

                  {/* Dish & Restaurant */}
                  <div className="mt-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h4 className="text-sm font-bold text-foreground">{alt.dishName}</h4>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {alt.dishId}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {alt.restaurantName} • {alt.cuisine}
                    </p>
                  </div>

                  {/* Metrics */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums text-foreground">
                    <span className="font-bold">₹{alt.priceRupees}</span>
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {alt.etaMinutes} min
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-muted-foreground">
                      <Star className="h-3 w-3 fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
                      {alt.rating.toFixed(1)}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-muted-foreground">
                      <Flame className="h-3 w-3 text-primary" aria-hidden="true" />
                      Spice {alt.spiceLevel}/5
                    </span>
                  </div>

                  {/* Explanation */}
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {alt.whySuggested}
                  </p>

                  {/* Embedded Compact SafetyPassportBadge */}
                  <div className="mt-2.5">
                    <SafetyPassportBadge passport={alt.safetyPassport} compact />
                  </div>
                </div>

                {/* Explicit Approval CTA */}
                <div className="mt-3 pt-2">
                  <button
                    type="button"
                    disabled={!canSelect}
                    onClick={() => onSelectDish?.(alt.dishId, alt.restaurantId)}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {isBusy
                      ? 'Adding...'
                      : alt.safetyPassport.isOrderable
                        ? 'Add with Confirmation'
                        : 'Unverified Allergen — Review Required'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mt-3 rounded-xl border border-[#FECDD3] bg-[#FFE4E6] p-3 text-xs text-[#9F1239]">
          No open dish in {rescue.hardConstraintsPreserved.city} satisfies all locked hard safety
          constraints. Adjust your dietary/allergen profile only if safe to do so.
        </div>
      )}

      {/* 1 Focused Clarifying Question + Quick Replies */}
      {rescue.clarifyingQuestion ? (
        <div className="mt-3 rounded-xl border border-border bg-surface p-3">
          <div className="flex items-start gap-2 text-xs">
            <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-semibold text-foreground">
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
                    className="inline-flex items-center rounded-full border border-[#FED7AA] bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground transition-colors hover:bg-[#FFE3CC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    {reply.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Explicit approval guarantee note */}
      <p className="mt-2 text-[11px] text-muted-foreground">
        Explicit confirmation required — Smart Rescue never auto-adds items to your cart.
      </p>
    </section>
  );
}
