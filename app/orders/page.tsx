'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ClipboardList, RotateCcw, ShieldAlert } from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import { Button, Card, StatusPill } from '@/components/ui/primitives';
import type { OrderRow, OrderStatus } from '@/lib/database/types';

function statusTone(status: OrderStatus): 'pass' | 'warn' | 'fail' | 'accent' {
  if (status === 'DELIVERED') return 'pass';
  if (status === 'CANCELLED') return 'fail';
  if (status === 'OUT_FOR_DELIVERY' || status === 'PREPARING') return 'warn';
  return 'accent';
}

export default function OrdersHistoryPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [reorderStatus, setReorderStatus] = useState<string | null>(null);
  const [reorderingId, setReorderingId] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/orders')
      .then((res) => res.json())
      .then((data) => {
        if (data.ok && Array.isArray(data.orders)) {
          setOrders(data.orders);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSafeReorder(orderId: string) {
    setReorderingId(orderId);
    setReorderStatus(null);
    try {
      const detailRes = await fetch(`/api/orders/${encodeURIComponent(orderId)}`);
      const detail = await detailRes.json();
      if (!detailRes.ok || !detail.ok || !Array.isArray(detail.items)) {
        setReorderStatus(detail.message ?? 'Could not load order items for reorder.');
        return;
      }

      let isFirst = true;
      for (const item of detail.items as Array<{ dish_id: string; quantity: number }>) {
        const addRes = await fetch('/api/cart/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'add',
            dish_id: item.dish_id,
            quantity: item.quantity,
            replace_cart: isFirst,
          }),
        });
        isFirst = false;
        const addJson = await addRes.json();
        if (!addRes.ok || !addJson.ok) {
          setReorderStatus(
            `Reorder blocked by Safety Passport: ${addJson.message ?? 'Item no longer matches your current safety profile or restaurant availability.'}`
          );
          return;
        }
      }

      router.push('/cart');
    } catch (err) {
      setReorderStatus(err instanceof Error ? err.message : 'Reorder failed.');
    } finally {
      setReorderingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#FFFBF5]">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#1C1917]">
              Previous Simulated Orders
            </h1>
            <p className="text-sm text-[#57534E]">
              Every order retains its immutable Safety Passport snapshot. Reorders always re-validate against your current profile.
            </p>
          </div>
          <Link href="/genie">
            <Button>New Genie Order</Button>
          </Link>
        </div>

        {reorderStatus && (
          <div
            role="alert"
            className="mb-5 flex items-center gap-2 rounded-2xl border border-[#FECDD3] bg-[#FFE4E6] px-4 py-3 text-xs font-medium text-[#9F1239]"
          >
            <ShieldAlert className="h-4 w-4 shrink-0" />
            {reorderStatus}
          </div>
        )}

        {loading ? (
          <Card className="p-8 text-center text-sm text-[#57534E]">Loading orders...</Card>
        ) : orders.length === 0 ? (
          <Card className="p-10 text-center">
            <ClipboardList className="mx-auto h-8 w-8 text-[#EA580C]" />
            <h2 className="mt-3 font-display text-lg font-bold">No simulated orders yet</h2>
            <p className="mt-1 text-sm text-[#57534E]">
              Ask Twiggy Genie for recommendations or browse restaurants to place your first verified order.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Link href="/genie">
                <Button>Open Genie AI</Button>
              </Link>
              <Link href="/restaurants">
                <Button variant="outline">Explore Restaurants</Button>
              </Link>
            </div>
          </Card>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => (
              <Card key={order.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#1C1917]">
                        {order.id}
                      </span>
                      <StatusPill tone={statusTone(order.status)}>{order.status}</StatusPill>
                      <StatusPill tone="unknown">Simulated</StatusPill>
                    </div>
                    <h2 className="mt-1 font-display text-lg font-bold">
                      {order.restaurant_name}{' '}
                      <span className="font-mono text-xs font-normal text-[#57534E]">
                        ({order.restaurant_id} • {order.delivery_city})
                      </span>
                    </h2>
                    <p className="mt-0.5 text-xs text-[#57534E]">
                      Placed {new Date(order.placed_at).toLocaleString()} • ETA {order.eta_minutes} min
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-lg font-extrabold text-[#1C1917]">
                      ₹{order.total_rupees}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={reorderingId === order.id}
                      onClick={() => handleSafeReorder(order.id)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {reorderingId === order.id ? 'Checking safety...' : 'Safe Reorder'}
                    </Button>
                    <Link href={`/orders/${encodeURIComponent(order.id)}`}>
                      <Button size="sm">
                        Track
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
