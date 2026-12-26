'use client';

import React, { useMemo, useState } from 'react';
import Image from 'next/image';
import { CheckCircle2, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { DietaryMark } from '@/components/ui/DietaryMark';
import { Card, StatusPill } from '@/components/ui/primitives';

interface SampleDishScenario {
  id: string;
  label: string;
  dishId: string;
  dishName: string;
  restaurantName: string;
  city: string;
  vegType: 'veg' | 'nonveg';
  jainFriendly: boolean;
  priceRupees: number;
  budgetRupees: number;
  etaBreakdown: string;
  allergensListed: string[];
  photoSrc: string;
  photoAlt: string;
}

const SHOWCASE_SCENARIOS: readonly SampleDishScenario[] = [
  {
    id: 'safe-dosa',
    label: 'Safe Match (D2114)',
    dishId: 'D2114',
    dishName: 'Mysore Masala Dosa (Regular)',
    restaurantName: 'Sweet Corner 85',
    city: 'Bengaluru',
    vegType: 'veg',
    jainFriendly: false,
    priceRupees: 272,
    budgetRupees: 300,
    etaBreakdown: '12m prep + 5m travel + 2m dispatch = 19 min',
    allergensListed: [],
    photoSrc: '/images/food/south-indian-dosa.webp',
    photoAlt: 'Representative South Indian masala dosa culinary presentation',
  },
  {
    id: 'peanut-trap',
    label: 'Peanut Trap (D0010)',
    dishId: 'D0010',
    dishName: 'Lemon Rice (Regular)',
    restaurantName: 'Chaat Hub 1',
    city: 'Bengaluru',
    vegType: 'veg',
    jainFriendly: true,
    priceRupees: 228,
    budgetRupees: 300,
    etaBreakdown: '25m prep + 21m travel + 2m dispatch = 48 min',
    allergensListed: ['peanut'],
    photoSrc: '/images/food/south-indian-tiffin.webp',
    photoAlt: 'Representative South Indian tiffin meal presentation',
  },
  {
    id: 'diet-block',
    label: 'Diet Guard (D0002)',
    dishId: 'D0002',
    dishName: 'Chettinad Chicken',
    restaurantName: 'Chaat Hub 1',
    city: 'Bengaluru',
    vegType: 'nonveg',
    jainFriendly: false,
    priceRupees: 286,
    budgetRupees: 300,
    etaBreakdown: '18m prep + 21m travel + 2m dispatch = 41 min',
    allergensListed: [],
    photoSrc: '/images/food/north-indian-nonveg.webp',
    photoAlt: 'Representative Indian non-vegetarian curry culinary presentation',
  },
];

export function HeroSafetyShowcase() {
  const [selectedId, setSelectedId] = useState<string>('safe-dosa');

  const scenario = useMemo(
    () => SHOWCASE_SCENARIOS.find((s) => s.id === selectedId) ?? SHOWCASE_SCENARIOS[0]!,
    [selectedId]
  );

  // Evaluate strictly under demo profile: Vegetarian + Peanut excluded + ₹300 budget
  const dietOk = scenario.vegType === 'veg';
  const allergenOk = !scenario.allergensListed.includes('peanut');
  const budgetOk = scenario.priceRupees <= scenario.budgetRupees;
  const overallPass = dietOk && allergenOk && budgetOk;

  return (
    <div className="space-y-4">
      {/* Interactive Dataset Sample Switcher */}
      <Card className="border-[#E5DFD5] bg-white/95 p-4 shadow-md backdrop-blur-xs transition-all duration-300">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#214E3A]">
            USP 1 • Genie Safety Passport
          </span>
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Try live dish safety checks">
            {SHOWCASE_SCENARIOS.map((item) => {
              const active = item.id === scenario.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedId(item.id)}
                  className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                    active
                      ? 'bg-[#20251F] text-white'
                      : 'bg-[#F3EFE7] text-[#555952] hover:bg-[#EAE4D8] hover:text-[#20251F]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-start gap-3 border-y border-[#EFEAE0] py-3">
          <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-xl border border-[#E5DFD5] bg-[#EFEAE0]">
            <Image
              key={scenario.photoSrc}
              src={scenario.photoSrc}
              alt={scenario.photoAlt}
              fill
              priority
              sizes="80px"
              className="object-cover transition-transform duration-500 animate-fade-in"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <DietaryMark
                    vegType={scenario.vegType}
                    jainFriendly={scenario.jainFriendly}
                  />
                  <h2 className="truncate font-display text-base font-bold text-[#20251F]">
                    {scenario.dishName}
                  </h2>
                </div>
                <p className="mt-0.5 font-mono text-xs text-[#555952]">
                  {scenario.dishId} • {scenario.restaurantName} • {scenario.city}
                </p>
              </div>
              <StatusPill tone={overallPass ? 'pass' : 'fail'}>
                {overallPass ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {overallPass ? 'PASS' : 'BLOCKED'}
              </StatusPill>
            </div>
          </div>
        </div>

        <div
          key={scenario.id}
          className="mt-3 space-y-1.5 text-xs animate-fade-in"
        >
          <div
            className={`flex flex-wrap items-center justify-between gap-1.5 rounded-xl px-3 py-1.5 ${
              allergenOk
                ? 'bg-[#E9F5EE] text-[#214E3A]'
                : 'bg-[#FFE4E6] text-[#9F1239]'
            }`}
          >
            <span className="font-medium">Peanut Allergy Check</span>
            <span className="font-bold">
              {allergenOk
                ? 'No listed allergen match'
                : 'Blocked: contains listed peanut allergen'}
            </span>
          </div>

          <div
            className={`flex flex-wrap items-center justify-between gap-1.5 rounded-xl px-3 py-1.5 ${
              dietOk
                ? 'bg-[#FAF8F4] text-[#20251F]'
                : 'bg-[#FFE4E6] text-[#9F1239]'
            }`}
          >
            <span className={dietOk ? 'text-[#555952]' : 'font-medium'}>
              Diet (Vegetarian) &amp; Budget
            </span>
            <span className="font-mono font-semibold tabular-nums">
              {dietOk
                ? `Veg • Open • ₹${scenario.priceRupees} ≤ ₹${scenario.budgetRupees}`
                : 'Blocked: Non-veg excluded by Veg diet'}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-[#FAF8F4] px-3 py-1.5 text-[#20251F]">
            <span className="text-[#555952]">Estimated Delivery</span>
            <span className="font-mono font-semibold tabular-nums">
              {scenario.etaBreakdown}
            </span>
          </div>
        </div>

        <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-[#555952]">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#214E3A]" aria-hidden="true" />
          <span>
            Interactive demo for Veg + Peanut-free profile. Based solely on listed menu allergen tags.
          </span>
        </p>
      </Card>

      {/* USP 2 Showcase Card */}
      <Card className="border-l-4 border-l-[#F3B64C] border-[#E5DFD5] bg-white/95 p-4 shadow-md backdrop-blur-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#B84014]">
            USP 2 • Genie Smart Rescue
          </p>
          <StatusPill tone="warn">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Hard Constraints Locked
          </StatusPill>
        </div>
        <p className="mt-1.5 text-xs font-semibold text-[#20251F]">
          Jain ≤ ₹200 in ≤ 15 min → 0 exact matches
        </p>
        <p className="mt-1 text-xs leading-relaxed text-[#555952]">
          Smart Rescue keeps Bengaluru + Open + Jain locked and proposes minimal trade-offs:{' '}
          <span className="font-mono font-semibold text-[#20251F]">D0158 ₹148 (+8m)</span> •{' '}
          <span className="font-mono font-semibold text-[#20251F]">D2107 ₹272 (+4m)</span> — awaiting your confirmation.
        </p>
      </Card>
    </div>
  );
}
