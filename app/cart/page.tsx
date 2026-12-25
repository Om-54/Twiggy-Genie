'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Minus, Plus, ShoppingBag, Store, Trash2 } from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import {
  CartSafetyPassportPanel,
  SafetyPassportBadge,
} from '@/components/safety-passport';
import { SmartRescuePanel } from '@/components/smart-rescue';
import { Button, Card, StatusPill } from '@/components/ui/primitives';
import type { CartViewResponse } from '@/lib/commerce/types';

export default function CartPage() {
  const router = useRouter();
  const [cart, setCart] = useState<CartViewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [needsBudgetApproval, setNeedsBudgetApproval] = useState<{
    dishId: string;
    quantity: number;
  } | null>(null);

  const loadCart = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/cart');
      const json = await res.json();
      if (res.ok && json.ok) {
        setCart(json as CartViewResponse);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/cart')
      .then((res) => res.json())
      .then((json) => {
        if (active && json.ok) {
          setCart(json as CartViewResponse);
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
    quantity: number,
    approveBudgetOverride = false
  ) {
    setBusyId(dishId);
    setFeedback(null);
    setNeedsBudgetApproval(null);
    try {
      const res = await fetch(`/api/cart/items/${encodeURIComponent(dishId)}`, {
        method: quantity === 0 ? 'DELETE' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:
          quantity === 0
            ? undefined
            : JSON.stringify({
                quantity,
                approve_budget_override: approveBudgetOverride,
              }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setFeedback(json.message ?? 'Could not update quantity.');
        if (json.error_code === 'BUDGET_EXCEEDED') {
          setNeedsBudgetApproval({ dishId, quantity });
        }
        return;
      }
      setCart(json as CartViewResponse);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#FFFBF5]">
      <AppHeader cartCount={cart?.items.reduce((s, i) => s + i.quantity, 0) ?? 0} />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <h1 className="mb-6 font-display text-2xl font-extrabold text-[#1C1917]">
          Live Cart & Safety Receipt
        </h1>

        {feedback && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#FECDD3] bg-[#FFE4E6] px-4 py-3 text-xs font-medium text-[#9F1239]">
            <span>{feedback}</span>
            {needsBudgetApproval && (
              <Button
                size="sm"
                onClick={() =>
                  updateQuantity(
                    needsBudgetApproval.dishId,
                    needsBudgetApproval.quantity,
                    true
                  )
                }
              >
                Approve Budget Increase
              </Button>
            )}
          </div>
        )}

        {loading ? (
          <Card className="p-8 text-center text-sm text-[#57534E]">Loading cart...</Card>
        ) : !cart || cart.items.length === 0 ? (
          <Card className="p-10 text-center">
            <ShoppingBag className="mx-auto h-9 w-9 text-[#EA580C]" />
            <h2 className="mt-3 font-display text-lg font-bold">Your cart is empty</h2>
            <p className="mt-1 text-sm text-[#57534E]">
              Ask Genie AI or browse restaurants to add safety-verified dishes.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Link href="/genie">
                <Button>Open Genie AI</Button>
              </Link>
              <Link href="/restaurants">
                <Button variant="outline">Browse Restaurants</Button>
              </Link>
            </div>
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              {cart.restaurant && (
                <Card className="flex items-center justify-between p-4">
                  <div className="flex items-center gap-2.5">
                    <Store className="h-5 w-5 text-[#EA580C]" />
                    <div>
                      <p className="font-display text-base font-bold">
                        {cart.restaurant.name}{' '}
                        <span className="font-mono text-xs font-normal text-[#57534E]">
                          ({cart.restaurant.id})
                        </span>
                      </p>
                      <p className="text-xs text-[#57534E]">
                        Single-kitchen cart lock active • Cart v{cart.cartVersion}
                      </p>
                    </div>
                  </div>
                  <StatusPill tone={cart.restaurant.is_open ? 'pass' : 'fail'}>
                    {cart.restaurant.is_open ? 'Open' : 'Closed'}
                  </StatusPill>
                </Card>
              )}

              {cart.items.map((item) => (
                <Card key={item.cartItemId} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-display text-base font-bold">
                        {item.dish.name}
                      </p>
                      <p className="font-mono text-xs text-[#57534E]">
                        {item.dish.id} • ₹{item.unitPriceRupees} each
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="inline-flex items-center rounded-xl border border-[#E7E0D6] bg-[#F7F3EC]">
                        <button
                          type="button"
                          aria-label={`Decrease ${item.dish.name}`}
                          disabled={busyId === item.dish.id}
                          onClick={() => updateQuantity(item.dish.id, item.quantity - 1)}
                          className="cursor-pointer p-2 hover:text-[#EA580C]"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="px-2.5 font-mono text-sm font-bold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${item.dish.name}`}
                          disabled={busyId === item.dish.id}
                          onClick={() => updateQuantity(item.dish.id, item.quantity + 1)}
                          className="cursor-pointer p-2 hover:text-[#EA580C]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <span className="min-w-[60px] text-right font-mono text-sm font-bold">
                        ₹{item.lineTotalRupees}
                      </span>

                      <button
                        type="button"
                        aria-label={`Remove ${item.dish.name}`}
                        disabled={busyId === item.dish.id}
                        onClick={() => updateQuantity(item.dish.id, 0)}
                        className="cursor-pointer rounded-lg p-1.5 text-[#9F1239] hover:bg-[#FFE4E6]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3">
                    <SafetyPassportBadge passport={item.safetyPassport} />
                  </div>
                </Card>
              ))}

              {cart.smartRescue && (
                <SmartRescuePanel rescue={cart.smartRescue} />
              )}
            </div>

            <div className="space-y-4 lg:col-span-5">
              <CartSafetyPassportPanel
                passport={cart.cartSafetyPassport}
                loading={loading}
                onRefresh={loadCart}
                onPreviewOrder={() => router.push('/checkout')}
              />

              <Button
                size="lg"
                className="w-full"
                disabled={!cart.cartSafetyPassport.isCheckoutAllowed}
                onClick={() => router.push('/checkout')}
              >
                Proceed to Order Preview
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
