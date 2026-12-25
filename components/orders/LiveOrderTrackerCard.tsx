'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Radio } from 'lucide-react';
import { Button } from '@/components/ui/primitives';

export function LiveOrderTrackerCard({
  orderId,
  restaurantName,
  totalRupees,
  initialStatus,
}: {
  orderId: string;
  restaurantName: string;
  totalRupees: number;
  initialStatus: string;
}) {
  const [liveStatus, setLiveStatus] = useState(initialStatus);
  const [streamConnected, setStreamConnected] = useState(false);

  useEffect(() => {
    const isTerminal =
      initialStatus === 'DELIVERED' || initialStatus === 'CANCELLED';
    if (isTerminal || typeof EventSource === 'undefined') {
      return;
    }

    const es = new EventSource(`/api/orders/${encodeURIComponent(orderId)}/stream`);
    es.onopen = () => setStreamConnected(true);
    es.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as { effectiveStatus?: string };
        if (parsed.effectiveStatus) {
          setLiveStatus(parsed.effectiveStatus);
          if (
            parsed.effectiveStatus === 'DELIVERED' ||
            parsed.effectiveStatus === 'CANCELLED'
          ) {
            setStreamConnected(false);
            es.close();
          }
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };
    es.onerror = () => {
      setStreamConnected(false);
      es.close();
    };

    return () => {
      es.close();
    };
  }, [orderId, initialStatus]);

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] p-3 text-xs text-[#166534]">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-mono font-bold">
            {orderId} • {liveStatus}
          </p>
          {streamConnected && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-[#166534]">
              <Radio className="h-3 w-3 animate-pulse text-[#EA580C]" aria-hidden="true" />
              Live SSE
            </span>
          )}
        </div>
        <p>
          {restaurantName} • ₹{totalRupees} (Simulated)
        </p>
      </div>
      <Link href={`/orders/${encodeURIComponent(orderId)}`}>
        <Button size="sm">Track Order →</Button>
      </Link>
    </div>
  );
}
