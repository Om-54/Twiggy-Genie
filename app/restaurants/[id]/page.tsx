'use client';

import React, { use, useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Flame,
  Lock,
  Plus,
  ShieldAlert,
  Star,
} from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import { ScrollReveal } from '@/components/motion/MotionPrimitives';
import { SafetyPassportBadge } from '@/components/safety-passport';
import { SmartRescuePanel } from '@/components/smart-rescue';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { DietaryMark } from '@/components/ui/DietaryMark';
import { StickyCartBar } from '@/components/ui/StickyCartBar';
import {
  Button,
  buttonVariants,
  Card,
  SkeletonCard,
  StatusPill,
} from '@/components/ui/primitives';
import { resolveFoodPhoto } from '@/lib/commerce/food-images';
import { formatAllergenLabel } from '@/lib/commerce/formatters';
import type { CartViewResponse, RestaurantMenuResponse } from '@/lib/commerce/types';

export default function RestaurantMenuPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();

  const [menu, setMenu] = useState<RestaurantMenuResponse | null>(null);
  const [cart, setCart] = useState<CartViewResponse | null>(null);
  const [compatibleOnly, setCompatibleOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [replacePrompt, setReplacePrompt] = useState<{
    dishId: string;
    dishName: string;
    existingRestaurantName?: string | null;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    message: string;
    canReplaceCart?: string;
    canApproveBudget?: string;
  } | null>(null);

  const loadCart = useCallback(async () => {
    try {
      const res = await fetch('/api/cart');
      if (res.ok) {
        const json = await res.json();
        if (json.ok) setCart(json as CartViewResponse);
      }
    } catch {
      // Guest viewer
    }
  }, []);

  useEffect(() => {
    let active = true;
    const hasSupabaseCookie =
      typeof document !== 'undefined' && document.cookie.includes('sb-');
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((hJson) => {
        if (!active) return;
        if (!hJson?.local_preview && !hasSupabaseCookie) return;
        return fetch('/api/cart')
          .then((res) => (res.ok ? res.json() : null))
          .then((json) => {
            if (active && json?.ok) setCart(json as CartViewResponse);
          });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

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
    options?: { replace_cart?: boolean; approve_budget_override?: boolean; dishName?: string }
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
        if (json.error_code === 'CART_CHANGED') {
          setReplacePrompt({
            dishId,
            dishName: options?.dishName ?? dishId,
            existingRestaurantName: cart?.restaurant?.name,
          });
          setFeedback(null);
          return;
        }
        setFeedback({
          type: 'err',
          message: json.message ?? 'Cannot add dish.',
          canReplaceCart: json.error_code === 'CART_CHANGED' ? dishId : undefined,
          canApproveBudget: json.error_code === 'BUDGET_EXCEEDED' ? dishId : undefined,
        });
        return;
      }
      setReplacePrompt(null);
      setFeedback({
        type: 'ok',
        message: `Added ${dishId}${options?.dishName ? ` • ${options.dishName}` : ''} to cart (Total ₹${json.totalRupees}).`,
      });
      loadCart();
    } finally {
      setBusyDishId(null);
    }
  }

  const totalCartItems =
    cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  return (
    <div className="min-h-screen bg-[#FAF8F4]">
      <AppHeader cartCountOverride={cart ? totalCartItems : undefined} />
      <main className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6">
        <div className="mb-4">
          <Link
            href="/restaurants"
            className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#555952] hover:text-[#E85D2A]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            All Kitchens
          </Link>
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2, 3, 4].map((k) => (
              <SkeletonCard key={k} />
            ))}
          </div>
        ) : menu ? (
          <div className="space-y-6">
            {/* Restaurant Hero Card */}
            <Card className="overflow-hidden p-0">
              <div className="grid md:grid-cols-12">
                <div className="relative aspect-[16/9] w-full bg-[#EFEAE0] md:col-span-4 md:aspect-auto md:min-h-[210px]">
                  <Image
                    src={
                      resolveFoodPhoto({
                        dishName: menu.dishes[0]?.dish.name,
                        cuisine: menu.restaurant.cuisine,
                        vegType: menu.dishes[0]?.dish.veg_type,
                      }).src
                    }
                    alt={`${menu.restaurant.cuisine} representative culinary spread`}
                    fill
                    priority
                    sizes="(max-width: 768px) 100vw, 360px"
                    className="object-cover"
                  />
                </div>

                <div className="flex flex-col justify-between p-5 sm:p-6 md:col-span-8">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill tone={menu.restaurant.is_open ? 'pass' : 'fail'}>
                          {menu.restaurant.is_open ? 'Open Now' : 'Closed — Ordering Disabled'}
                        </StatusPill>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F3EFE7] px-2.5 py-0.5 font-mono text-xs font-bold text-[#20251F]">
                          <Star className="h-3 w-3 fill-[#F3B64C] text-[#F3B64C]" aria-hidden="true" />
                          {menu.restaurant.rating.toFixed(1)}
                        </span>
                        <span className="font-mono text-xs text-[#555952]">
                          {menu.restaurant.id}
                        </span>
                        {menu.restaurant.injection_detected && (
                          <StatusPill tone="warn">
                            Untrusted text filtered
                          </StatusPill>
                        )}
                      </div>

                      <h1 className="mt-2 font-display text-2xl font-extrabold text-[#20251F] sm:text-3xl">
                        {menu.restaurant.name}
                      </h1>
                      <p className="mt-1 text-sm font-medium text-[#555952]">
                        {menu.restaurant.cuisine} • {menu.restaurant.city} • Hours{' '}
                        {menu.restaurant.open_hours}
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-[#555952]">
                        {menu.restaurant.sanitized_summary}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EFEAE0] pt-3">
                    <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-[#555952]">
                      <span>
                        {menu.distanceKm} km away (~{menu.estimatedTravelMinutes}m travel)
                      </span>
                      <span className="font-bold text-[#214E3A]">
                        {menu.compatibleDishesCount} / {menu.totalDishes} profile-safe dishes
                      </span>
                    </div>

                    <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-xl border border-[#E5DFD5] bg-[#FAF8F4] px-3 text-xs font-semibold text-[#20251F]">
                      <input
                        type="checkbox"
                        checked={compatibleOnly}
                        onChange={(e) => setCompatibleOnly(e.target.checked)}
                        className="h-4 w-4 accent-[#E85D2A]"
                      />
                      Safe for my profile only
                    </label>
                  </div>
                </div>
              </div>
            </Card>

            {feedback && (
              <div
                role="status"
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold ${
                  feedback.type === 'ok'
                    ? 'border-[#214E3A]/20 bg-[#E9F5EE] text-[#214E3A]'
                    : 'border-[#FECDD3] bg-[#FFE4E6] text-[#9F1239]'
                }`}
              >
                <span className="flex items-center gap-2">
                  {feedback.type === 'err' && (
                    <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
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
                      Replace Cart &amp; Add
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
                    <Link
                      href="/cart"
                      className={buttonVariants({ variant: 'forest', size: 'sm' })}
                    >
                      View Cart →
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
              {menu.dishes.map(({ dish, safetyPassport }, idx) => {
                const isBlocked = !safetyPassport.isOrderable || !menu.restaurant.is_open;
                const photo = resolveFoodPhoto({
                  dishName: dish.name,
                  cuisine: menu.restaurant.cuisine,
                  vegType: dish.veg_type,
                  seedIndex: idx,
                });

                const blockLabel = !menu.restaurant.is_open
                  ? 'Closed'
                  : safetyPassport.failedChecks.some((c) => c.category === 'allergen_check')
                    ? 'Allergen Blocked'
                    : safetyPassport.failedChecks.some(
                          (c) =>
                            c.category === 'dietary_compatibility' ||
                            c.category === 'jain_compatibility'
                        )
                      ? 'Excluded Diet'
                      : 'Unavailable';

                return (
                  <ScrollReveal key={dish.id} delayMs={Math.min((idx % 6) * 30, 150)}>
                    <Card
                      className={`flex h-full flex-col justify-between p-4 transition-all duration-200 ${
                        isBlocked ? 'bg-[#FAF8F4]/70 opacity-90' : 'hover:border-[#E85D2A]/40 hover:shadow-sm'
                      }`}
                    >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[#E5DFD5] bg-[#EFEAE0]">
                            <Image
                              src={photo.src}
                              alt={photo.alt}
                              fill
                              sizes="80px"
                              className="object-cover"
                            />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <DietaryMark
                                vegType={dish.veg_type}
                                jainFriendly={dish.jain_friendly}
                              />
                              <span className="font-mono text-[11px] font-medium text-[#555952]">
                                {dish.id}
                              </span>
                            </div>

                            <h2 className="mt-1 font-display text-base font-bold text-[#20251F]">
                              {dish.name}
                            </h2>

                            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#555952]">
                              <span className="inline-flex items-center gap-0.5">
                                <Flame className="h-3 w-3 text-[#E85D2A]" aria-hidden="true" />
                                Spice {dish.spice_level}/5
                              </span>
                              <span>• ★{Number(dish.rating).toFixed(1)}</span>
                              <span>• Prep {dish.prep_minutes}m</span>
                            </p>

                            {dish.allergens.length > 0 && (
                              <p className="mt-1 text-[11px] font-semibold text-[#9F1239]">
                                Contains: {dish.allergens.map(formatAllergenLabel).join(', ')}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <p className="font-mono text-base font-extrabold tabular-nums text-[#20251F]">
                            ₹{dish.price}
                          </p>
                          {isBlocked ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled
                              className="mt-2 text-[11px] text-[#555952]"
                              title="Blocked by your Safety Passport profile"
                            >
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              {blockLabel}
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              className="mt-2 min-w-[78px]"
                              disabled={busyDishId === dish.id}
                              onClick={() => addDish(dish.id, { dishName: dish.name })}
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              {busyDishId === dish.id ? 'Adding...' : 'Add'}
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="mt-3">
                        <SafetyPassportBadge passport={safetyPassport} />
                      </div>
                    </div>
                  </Card>
                  </ScrollReveal>
                );
              })}
            </div>
          </div>
        ) : (
          <Card className="p-6 text-sm font-medium text-[#9F1239]">
            <AlertCircle className="mr-2 inline h-4 w-4" aria-hidden="true" />
            {feedback?.message ?? 'Restaurant unavailable.'}
          </Card>
        )}
      </main>

      {/* Cross-Restaurant Replacement Sheet */}
      <BottomSheet
        open={Boolean(replacePrompt)}
        onClose={() => setReplacePrompt(null)}
        title="Replace items in your cart?"
        subtitle={
          replacePrompt?.existingRestaurantName
            ? `Currently ordering from ${replacePrompt.existingRestaurantName}`
            : 'Single-kitchen order policy'
        }
      >
        <p className="text-sm text-[#555952]">
          Orders come from one kitchen at a time so ETA and safety checks remain accurate. Replace your existing cart with{' '}
          <strong className="text-[#20251F]">{replacePrompt?.dishName}</strong>?
        </p>
        <div className="mt-5 flex gap-2.5">
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => setReplacePrompt(null)}
          >
            Keep Current Cart
          </Button>
          <Button
            variant="primary"
            className="flex-1"
            disabled={!replacePrompt || busyDishId === replacePrompt.dishId}
            onClick={() =>
              replacePrompt &&
              addDish(replacePrompt.dishId, {
                replace_cart: true,
                dishName: replacePrompt.dishName,
              })
            }
          >
            Replace Cart &amp; Add
          </Button>
        </div>
      </BottomSheet>

      <StickyCartBar
        itemCount={totalCartItems}
        totalRupees={cart?.totalRupees ?? 0}
        restaurantName={cart?.restaurant?.name}
        safetyOk={cart?.cartSafetyPassport.isCheckoutAllowed}
      />
    </div>
  );
}
