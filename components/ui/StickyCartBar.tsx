'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldCheck, ShoppingBag } from 'lucide-react';
import { buttonVariants } from '@/components/ui/primitives';

export interface StickyCartBarProps {
  itemCount: number;
  totalRupees: number;
  restaurantName?: string | null;
  safetyOk?: boolean;
  href?: string;
}

export function StickyCartBar({
  itemCount,
  totalRupees,
  restaurantName,
  safetyOk = true,
  href = '/cart',
}: StickyCartBarProps) {
  if (itemCount <= 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-40 px-4 sm:bottom-5 animate-slide-up">
      <div className="pointer-events-auto mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl border border-[#20251F]/15 bg-[#20251F] px-4 py-2.5 text-[#FAF8F4] shadow-xl">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold tabular-nums sm:text-sm">
            <ShoppingBag className="h-4 w-4 shrink-0 text-[#F3B64C]" aria-hidden="true" />
            <span>
              {itemCount} {itemCount === 1 ? 'item' : 'items'} • ₹{totalRupees}
            </span>
            {safetyOk && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#214E3A] px-2 py-0.5 text-[10px] font-semibold text-white">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Verified
              </span>
            )}
          </div>
          {restaurantName && (
            <p className="mt-0.5 truncate text-[11px] text-[#FAF8F4]/75">
              {restaurantName} • Zero hidden fees
            </p>
          )}
        </div>

        <Link
          href={href}
          className={buttonVariants({
            variant: 'primary',
            size: 'sm',
            className: 'shrink-0 px-3.5 text-xs',
          })}
        >
          View Cart
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
