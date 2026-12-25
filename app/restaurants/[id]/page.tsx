'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, Flame, Plus, ShieldAlert } from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import { SafetyPassportBadge } from '@/components/safety-passport';
import { SmartRescuePanel } from '@/components/smart-rescue';
import { Button, Card, StatusPill } from '@/components/ui/primitives';
import type { RestaurantMenuResponse } from '@/lib/commerce/types';

export default function RestaurantMenuPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();

  const [menu, setMenu] = useState<RestaurantMenuResponse | null>(null);
  const [compatibleOnly, setCompatibleOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    message: string;
    canReplaceCart?: string;
    canApproveBudget?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const sp = new URLSearchParams();
    if (compatibleOnly) sp.set('compatible_only', 'true');
    fetch(`/api/restaurants/${encodeURIComponent(id)}/menu?${sp.toString()}`)
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (!active) return;
        if (ok && json.ok) {
          setMenu(json as RestaurantMenuResponse);
        } else {
          setFeedback({ type: 'err', message: json.message ?? 'Restaurant not found.' });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, compatibleOnly]);

  async function addDish(
    dishId: string,
    options?: { replace_cart?: boolean; approve_budget_override?: boolean }
  ) {
    setBusyDishId(dishId);
    setFeedback(null);
    try {
      const res = await fetch('/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add',
          dish_id: dishId,
          quantity: 1,
          replace_cart: options?.replace_cart ?? false,
          approve_budget_override: options?.approve_budget_override ?? false,
        }),
      });
      if (res.status === 401) {
        router.push(`/login?next=/restaurants/${encodeURIComponent(id)}`);
        return;
      }
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setFeedback({
          type: 'err',
          message: json.message ?? 'Cannot add dish.',
          canReplaceCart: json.error_code === 'CART_CHANGED' ? dishId : undefined,
          canApproveBudget: json.error_code === 'BUDGET_EXCEEDED' ? dishId : undefined,
        });
        return;
      }
      setFeedback({
        type: 'ok',
        message: `Added ${dishId} to cart (Total ₹${json.totalRupees}).`,
      });
    } finally {
      setBusyDishId(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#FFFBF5]">
      <AppHeader />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-4">
          <Link
            href="/restaurants"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] hover:text-[#EA580C]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Restaurants
          </Link>
        </div>

        {loading ? (
          <Card className="p-8 text-center text-sm text-[#57534E]">Loading menu...</Card>
        ) : menu ? (
          <div className="space-y-6">
            <Card className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#57534E]">
                      {menu.restaurant.id}
                    </span>
                    <StatusPill tone={menu.restaurant.is_open ? 'pass' : 'fail'}>
                      {menu.restaurant.is_open ? 'Open Now' : 'Closed — Ordering Disabled'}
                    </StatusPill>
                    {menu.restaurant.injection_detected && (
                      <StatusPill tone="warn">
                        Injection Isolated & Stripped
                      </StatusPill>
                    )}
                  </div>
                  <h1 className="mt-2 font-display text-2xl font-extrabold text-[#1C1917]">
                    {menu.restaurant.name}
                  </h1>
                  <p className="mt-1 text-sm text-[#57534E]">
                    {menu.restaurant.cuisine} • {menu.restaurant.city} • Hours{' '}
                    {menu.restaurant.open_hours} • ★{menu.restaurant.rating.toFixed(1)}
                  </p>
                  <p className="mt-2 text-xs text-[#57534E]">
                    {menu.restaurant.sanitized_summary}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-2">
                  <span className="font-mono text-xs text-[#57534E]">
                    {menu.distanceKm} km away (~{menu.estimatedTravelMinutes}m travel)
                  </span>
                  <span className="text-xs font-semibold text-[#166534]">
                    {menu.compatibleDishesCount} / {menu.totalDishes} profile-safe dishes
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={compatibleOnly}
                      onChange={(e) => setCompatibleOnly(e.target.checked)}
                      className="accent-[#EA580C]"
                    />
                    Compatible dishes only
                  </label>
                </div>
              </div>
            </Card>

            {feedback && (
              <div
                role="status"
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium ${
                  feedback.type === 'ok'
                    ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]'
                    : 'border-[#FECDD3] bg-[#FFE4E6] text-[#9F1239]'
                }`}
              >
                <span className="flex items-center gap-2">
                  {feedback.type === 'err' && <ShieldAlert className="h-4 w-4 shrink-0" />}
                  {feedback.message}
                </span>

                <div className="flex gap-2">
                  {feedback.canReplaceCart && (
                    <Button
                      size="sm"
                      onClick={() =>
                        addDish(feedback.canReplaceCart!, { replace_cart: true })
                      }
                    >
                      Replace Cart & Add
                    </Button>
                  )}
                  {feedback.canApproveBudget && (
                    <Button
                      size="sm"
                      onClick={() =>
                        addDish(feedback.canApproveBudget!, {
                          approve_budget_override: true,
                        })
                      }
                    >
                      Approve Budget Increase
                    </Button>
                  )}
                  {feedback.type === 'ok' && (
                    <Link href="/cart">
                      <Button size="sm">View Cart →</Button>
                    </Link>
                  )}
                </div>
              </div>
            )}

            {menu.smartRescue && (
              <SmartRescuePanel
                rescue={menu.smartRescue}
                busyDishId={busyDishId}
                onSelectDish={(dishId) => addDish(dishId, { replace_cart: true })}
              />
            )}

            <div className="grid gap-4 md:grid-cols-2">
              {menu.dishes.map(({ dish, safetyPassport }) => (
                <Card key={dish.id} className="flex flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-[#57534E]">
                            {dish.id}
                          </span>
                          <StatusPill
                            tone={
                              dish.veg_type === 'veg'
                                ? 'pass'
                                : dish.veg_type === 'egg'
                                  ? 'warn'
                                  : 'fail'
                            }
                          >
                            {dish.veg_type}
                          </StatusPill>
                          {dish.jain_friendly && (
                            <StatusPill tone="accent">Jain</StatusPill>
                          )}
                        </div>
                        <h2 className="mt-1.5 font-display text-base font-bold text-[#1C1917]">
                          {dish.name}
                        </h2>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#57534E]">
                          <span className="inline-flex items-center gap-0.5">
                            <Flame className="h-3 w-3 text-[#EA580C]" />
                            Spice {dish.spice_level}/5
                          </span>
                          <span>• ★{Number(dish.rating).toFixed(1)}</span>
                          <span>• Prep {dish.prep_minutes}m</span>
                          {dish.allergens.length > 0 && (
                            <span className="text-[#9F1239]">
                              • Allergens: {dish.allergens.join(', ')}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="font-mono text-base font-extrabold text-[#1C1917]">
                          ₹{dish.price}
                        </p>
                        <Button
                          size="sm"
                          className="mt-2"
                          disabled={busyDishId === dish.id || !menu.restaurant.is_open}
                          onClick={() => addDish(dish.id)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {busyDishId === dish.id ? 'Adding...' : 'Add'}
                        </Button>
                      </div>
                    </div>

                    <div className="mt-3">
                      <SafetyPassportBadge passport={safetyPassport} />
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        ) : (
          <Card className="p-6 text-sm text-[#9F1239]">
            <AlertCircle className="mr-2 inline h-4 w-4" />
            {feedback?.message ?? 'Restaurant unavailable.'}
          </Card>
        )}
      </main>
    </div>
  );
}
