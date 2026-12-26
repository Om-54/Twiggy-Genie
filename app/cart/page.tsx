'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import { CartSafetyPassportPanel } from '@/components/safety-passport';
import { SmartRescuePanel } from '@/components/smart-rescue';
import { DietaryMark } from '@/components/ui/DietaryMark';
import { UndoToast } from '@/components/ui/UndoToast';
import { Button, buttonVariants, Card, SkeletonCard } from '@/components/ui/primitives';
import { resolveFoodPhoto } from '@/lib/commerce/food-images';
import type { CartViewResponse } from '@/lib/commerce/types';

export default function CartPage() {
  const router = useRouter();
  const [cart, setCart] = useState<CartViewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingBudgetQty, setPendingBudgetQty] = useState<{
    dishId: string;
    quantity: number;
  } | null>(null);
  const [undoToast, setUndoToast] = useState<{
    dishId: string;
    dishName: string;
    quantity: number;
  } | null>(null);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  const loadCart = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/cart');
      const json = await res.json();
      if (res.ok && json.ok) {
        setCart(json as CartViewResponse);
        setError(null);
      } else {
        setError(json.message ?? 'Could not load cart.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch cart.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/cart')
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json.ok) {
          setCart(json as CartViewResponse);
          setError(null);
        } else {
          setError(json.message ?? 'Could not load cart.');
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to fetch cart.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function updateQuantity(
    dishId: string,
    nextQty: number,
    options?: {
      approveBudget?: boolean;
      dishName?: string;
      previousQty?: number;
      skipUndo?: boolean;
    }
  ) {
    setBusyId(dishId);
    setError(null);
    setPendingBudgetQty(null);
    try {
      const res = await fetch('/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: nextQty <= 0 ? 'remove' : 'set_quantity',
          dish_id: dishId,
          quantity: Math.max(0, nextQty),
          approve_budget_override: options?.approveBudget ?? false,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.message ?? 'Unable to update cart.');
        if (json.error_code === 'BUDGET_EXCEEDED') {
          setPendingBudgetQty({ dishId, quantity: Math.max(1, nextQty) });
        }
        return;
      }
      setCart(json as CartViewResponse);
      if (
        nextQty <= 0 &&
        !options?.skipUndo &&
        options?.previousQty &&
        options.previousQty > 0
      ) {
        setUndoToast({
          dishId,
          dishName: options.dishName ?? dishId,
          quantity: options.previousQty,
        });
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleUndoRemove() {
    if (!undoToast) return;
    const restore = undoToast;
    setUndoToast(null);
    setBusyId(restore.dishId);
    setError(null);
    try {
      const res = await fetch('/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add',
          dish_id: restore.dishId,
          quantity: restore.quantity,
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setCart(json as CartViewResponse);
      } else {
        setError(json.message ?? 'Could not restore item.');
      }
    } finally {
      setBusyId(null);
    }
  }

  const totalItems =
    cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  return (
    <div className="min-h-screen bg-[#FAF8F4]">
      <AppHeader cartCountOverride={cart ? totalItems : undefined} />
      <main className="mx-auto max-w-6xl px-4 py-8 pb-24 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#20251F] sm:text-3xl">
              Your Cart &amp; Safety Receipt
            </h1>
            <p className="mt-0.5 text-sm text-[#555952]">
              Every price, diet check, allergen check, and estimated ETA updates live with zero hidden fees.
            </p>
          </div>
          {cart?.restaurant && (
            <Link
              href={`/restaurants/${cart.restaurant.id}`}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              + Add more from {cart.restaurant.name}
            </Link>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FECDD3] bg-[#FFE4E6] px-4 py-3 text-xs font-semibold text-[#9F1239]"
          >
            <span>{error}</span>
            <div className="flex flex-wrap gap-2">
              {pendingBudgetQty && (
                <Button
                  size="sm"
                  onClick={() =>
                    updateQuantity(pendingBudgetQty.dishId, pendingBudgetQty.quantity, {
                      approveBudget: true,
                    })
                  }
                >
                  Approve Budget Increase
                </Button>
              )}
              <Link
                href="/profile"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                Adjust Profile Budget
              </Link>
            </div>
          </div>
        )}

        {loading ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-4">
              <SkeletonCard />
            </div>
            <div className="lg:col-span-5">
              <SkeletonCard />
            </div>
          </div>
        ) : !cart || cart.items.length === 0 ? (
          <Card className="p-10 text-center">
            <ShoppingBag className="mx-auto h-10 w-10 text-[#E85D2A]" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold text-[#20251F]">
              Your cart is empty
            </h2>
            <p className="mt-1 text-sm text-[#555952]">
              Ask Genie to recommend safe dishes or explore all 120 verified kitchens.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Link
                href="/genie"
                className={buttonVariants({ variant: 'forest', size: 'md' })}
              >
                <Sparkles className="h-4 w-4 text-[#F3B64C]" aria-hidden="true" />
                Order with Genie
              </Link>
              <Link
                href="/restaurants"
                className={buttonVariants({ variant: 'outline', size: 'md' })}
              >
                Browse Kitchens
              </Link>
            </div>
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              {cart.restaurant && (
                <Card className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-display text-base font-bold text-[#20251F]">
                        {cart.restaurant.name}{' '}
                        <span className="font-mono text-xs font-normal text-[#555952]">
                          ({cart.restaurant.id})
                        </span>
                      </p>
                      <p className="text-xs text-[#555952]">
                        {cart.restaurant.cuisine} • {cart.restaurant.city} • Delivering to{' '}
                        {cart.deliveryAddress}
                      </p>
                    </div>
                    <span className="rounded-full bg-[#E9F5EE] px-2.5 py-0.5 text-xs font-bold text-[#214E3A]">
                      {cart.restaurant.is_open ? 'Open Now' : 'Closed'}
                    </span>
                  </div>
                </Card>
              )}

              {cart.items.map((item, idx) => {
                const photo = resolveFoodPhoto({
                  dishName: item.dish.name,
                  cuisine: cart.restaurant?.cuisine,
                  vegType: item.dish.veg_type,
                  seedIndex: idx,
                });

                return (
                  <Card
                    key={item.cartItemId}
                    onTouchStart={(e) => {
                      setTouchStartX(e.touches[0]?.clientX ?? null);
                    }}
                    onTouchEnd={(e) => {
                      if (touchStartX === null) return;
                      const endX = e.changedTouches[0]?.clientX ?? touchStartX;
                      if (touchStartX - endX > 85 && busyId !== item.dish.id) {
                        void updateQuantity(item.dish.id, 0, {
                          dishName: item.dish.name,
                          previousQty: item.quantity,
                        });
                      }
                      setTouchStartX(null);
                    }}
                    className="p-4 transition hover:border-[#D8D0C3]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-xl border border-[#E5DFD5] bg-[#EFEAE0]">
                          <Image
                            src={photo.src}
                            alt={photo.alt}
                            fill
                            sizes="80px"
                            className="object-cover"
                          />
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <DietaryMark
                              vegType={item.dish.veg_type}
                              jainFriendly={item.dish.jain_friendly}
                            />
                            <h2 className="truncate font-display text-base font-bold text-[#20251F]">
                              {item.dish.name}
                            </h2>
                          </div>
                          <p className="mt-0.5 font-mono text-xs text-[#555952] tabular-nums">
                            {item.dish.id} • ₹{item.unitPriceRupees} each
                          </p>
                        </div>
                      </div>

                      {/* Accessible >=44x44 touch controls */}
                      <div className="flex items-center gap-2.5">
                        <div className="inline-flex items-center rounded-xl border border-[#E5DFD5] bg-[#FAF8F4]">
                          <button
                            type="button"
                            aria-label={`Decrease ${item.dish.name}`}
                            disabled={busyId === item.dish.id}
                            onClick={() =>
                              updateQuantity(item.dish.id, item.quantity - 1, {
                                dishName: item.dish.name,
                                previousQty: item.quantity,
                              })
                            }
                            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center text-[#20251F] hover:text-[#E85D2A] disabled:opacity-50"
                          >
                            <Minus className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <span className="min-w-[28px] text-center font-mono text-sm font-bold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase ${item.dish.name}`}
                            disabled={busyId === item.dish.id}
                            onClick={() =>
                              updateQuantity(item.dish.id, item.quantity + 1, {
                                dishName: item.dish.name,
                              })
                            }
                            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center text-[#20251F] hover:text-[#E85D2A] disabled:opacity-50"
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>

                        <span className="min-w-[68px] text-right font-mono text-base font-extrabold tabular-nums text-[#20251F]">
                          ₹{item.lineTotalRupees}
                        </span>

                        <button
                          type="button"
                          aria-label={`Remove ${item.dish.name}`}
                          disabled={busyId === item.dish.id}
                          onClick={() =>
                            updateQuantity(item.dish.id, 0, {
                              dishName: item.dish.name,
                              previousQty: item.quantity,
                            })
                          }
                          className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl text-[#9F1239] hover:bg-[#FFE4E6] disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </Card>
                );
              })}

              {cart.smartRescue && (
                <SmartRescuePanel
                  rescue={cart.smartRescue}
                  busyDishId={busyId}
                  onSelectDish={(dishId) =>
                    updateQuantity(dishId, 1, { approveBudget: false })
                  }
                />
              )}

              <p className="text-[11px] text-[#555952] sm:hidden">
                Tip: Swipe left on an item row or tap the trash icon to remove with 4-second Undo.
              </p>
            </div>

            <div className="space-y-4 lg:col-span-5">
              <div className="lg:sticky lg:top-20 space-y-4">
                {cart.requiresSecondConfirm && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-[#F3B64C] bg-[#FFF5E2] p-3.5 text-xs text-[#20251F]">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#B84014]"
                      aria-hidden="true"
                    />
                    <span>
                      <strong>High-Value Protection (&gt; ₹2,000):</strong> Orders above
                      ₹2,000 require an extra explicit confirmation step at checkout.
                    </span>
                  </div>
                )}

                {/* Single clean CartSafetyPassportPanel without duplicate Preview button */}
                <div data-care-target="cart-passport">
                  <CartSafetyPassportPanel
                    passport={cart.cartSafetyPassport}
                    onRefresh={loadCart}
                  />
                </div>

                <Button
                  size="lg"
                  className="w-full"
                  data-care-target="cart-preview-btn"
                  disabled={!cart.cartSafetyPassport.isCheckoutAllowed || busyId !== null}
                  onClick={() => router.push('/checkout')}
                >
                  Proceed to Order Preview
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </main>

      <UndoToast
        visible={Boolean(undoToast)}
        message={undoToast ? `Removed ${undoToast.dishName}` : ''}
        busy={Boolean(undoToast && busyId === undoToast.dishId)}
        onDismiss={() => setUndoToast(null)}
        onUndo={() => void handleUndoRemove()}
      />
    </div>
  );
}
