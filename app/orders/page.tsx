'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ClipboardList, RotateCcw, ShieldAlert } from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import { Button, buttonVariants, Card, SkeletonCard, StatusPill } from '@/components/ui/primitives';
import { formatOrderStatusLabel } from '@/lib/commerce/formatters';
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
            `Reorder blocked by Safety Passport: ${addJson.message ?? 'Item no longer matches your current safety profile or kitchen availability.'}`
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
    <div className="min-h-screen bg-[#FAF8F4]">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#20251F] sm:text-3xl">
              Your Simulated Orders
            </h1>
            <p className="mt-0.5 text-sm text-[#555952]">
              Every order stores its verified Safety Passport snapshot. Reordering always checks your latest safety settings.
            </p>
          </div>
          <Link href="/genie" className={buttonVariants({ variant: 'primary', size: 'md' })}>
            New Genie Order
          </Link>
        </div>

        {reorderStatus && (
          <div
            role="alert"
            className="mb-5 flex items-center gap-2 rounded-2xl border border-[#FECDD3] bg-[#FFE4E6] px-4 py-3 text-xs font-semibold text-[#9F1239]"
          >
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            {reorderStatus}
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : orders.length === 0 ? (
          <Card className="p-10 text-center">
            <ClipboardList className="mx-auto h-9 w-9 text-[#E85D2A]" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold text-[#20251F]">
              No simulated orders yet
            </h2>
            <p className="mt-1 text-sm text-[#555952]">
              Ask Genie for safe recommendations or explore 120 kitchens across India.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Link href="/genie" className={buttonVariants({ variant: 'primary', size: 'md' })}>
                Open Genie AI
              </Link>
              <Link href="/restaurants" className={buttonVariants({ variant: 'outline', size: 'md' })}>
                Explore Kitchens
              </Link>
            </div>
          </Card>
        ) : (
          <div className="space-y-4" data-care-target="orders-list">
            {orders.map((order) => (
              <Card key={order.id} className="p-5 transition hover:border-[#D8D0C3]">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#20251F]">
                        {order.id}
                      </span>
                      <StatusPill tone={statusTone(order.status)}>
                        {formatOrderStatusLabel(order.status)}
                      </StatusPill>
                      <StatusPill tone="unknown">Simulated</StatusPill>
                    </div>
                    <h2 className="mt-1.5 font-display text-lg font-bold text-[#20251F]">
                      {order.restaurant_name}{' '}
                      <span className="font-mono text-xs font-normal text-[#555952]">
                        ({order.restaurant_id} • {order.delivery_city})
                      </span>
                    </h2>
                    <p className="mt-0.5 text-xs text-[#555952]">
                      Placed {new Date(order.placed_at).toLocaleString()} • ETA{' '}
                      {order.eta_minutes} min
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-lg font-extrabold tabular-nums text-[#20251F]">
                      ₹{order.total_rupees}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={reorderingId === order.id}
                      onClick={() => handleSafeReorder(order.id)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      {reorderingId === order.id ? 'Checking safety...' : 'Safe Reorder'}
                    </Button>
                    <Link
                      href={`/orders/${encodeURIComponent(order.id)}`}
                      className={buttonVariants({ variant: 'primary', size: 'sm' })}
                    >
                      Track
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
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
