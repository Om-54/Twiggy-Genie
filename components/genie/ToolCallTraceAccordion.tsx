'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Terminal,
} from 'lucide-react';

export interface ToolTracePart {
  toolCallId?: string;
  toolName: string;
  state?: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
}

const TOOL_LABELS: Record<string, string> = {
  search_restaurants: 'Searched safe kitchens & dishes',
  get_menu: 'Checked restaurant menu',
  add_to_cart: 'Updated cart with safety check',
  view_cart: 'Loaded live cart receipt',
  preview_order: 'Prepared order confirmation',
  place_order: 'Submitted verified simulated order',
  track_order: 'Checked delivery timeline',
  cancel_order: 'Processed order cancellation',
};

function summarizeOutput(output: unknown): string {
  if (!output || typeof output !== 'object') {
    return typeof output === 'string' ? output.slice(0, 120) : 'Completed';
  }
  const obj = output as Record<string, unknown>;
  const sc =
    obj.structuredContent && typeof obj.structuredContent === 'object'
      ? (obj.structuredContent as Record<string, unknown>)
      : obj;

  if (sc.ok === false && typeof sc.error_code === 'string') {
    return `${sc.error_code}: ${String(sc.message ?? 'Blocked')}`;
  }
  if (sc.status === 'SECOND_CONFIRMATION_REQUIRED') {
    return `High-value extra confirmation requested (₹${String(sc.total_rupees ?? '')} > ₹2,000)`;
  }
  if (Array.isArray(sc.restaurants)) {
    const rescue = sc.smartRescue ? ' • Smart Rescue activated' : '';
    return `${sc.restaurants.length} kitchen(s), ${
      Array.isArray(sc.topMatchingDishes) ? sc.topMatchingDishes.length : 0
    } safe dish match(es)${rescue}`;
  }
  if (Array.isArray(sc.dishes)) {
    return `Menu loaded (${sc.dishes.length} dishes, ${String(sc.compatibleDishesCount ?? 0)} compatible)`;
  }
  if (typeof sc.confirmation_id === 'string') {
    return `Preview ready • ₹${String(sc.total_rupees ?? 0)} • Confirmation issued`;
  }
  if (sc.order && typeof sc.order === 'object') {
    const order = sc.order as Record<string, unknown>;
    return `Order ${String(order.id ?? '')} • ${String(sc.effectiveStatus ?? order.status ?? '')}`;
  }
  if (Array.isArray(sc.items)) {
    return `Cart: ${sc.items.length} line(s) • ₹${String(sc.totalRupees ?? 0)}`;
  }
  return 'Tool completed';
}

export function ToolCallTraceAccordion({
  parts,
  latencyMs,
}: {
  parts: ToolTracePart[];
  latencyMs?: number;
}) {
  const [open, setOpen] = useState(false);
  if (parts.length === 0) return null;

  return (
    <div className="mb-3 rounded-xl border border-[#E5DFD5] bg-[#FAF8F4] text-xs">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex min-h-[36px] w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-left font-semibold text-[#555952] transition hover:text-[#20251F]"
      >
        <span className="flex items-center gap-2">
          <Terminal className="h-3.5 w-3.5 text-[#214E3A]" aria-hidden="true" />
          <span>
            Verified {parts.length} backend check{parts.length > 1 ? 's' : ''} (MCP Tool Trace)
          </span>
          {typeof latencyMs === 'number' && Number.isFinite(latencyMs) && latencyMs > 0 && (
            <span className="rounded-full bg-[#EFEAE0] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#555952] tabular-nums">
              {latencyMs >= 1000 ? `${(latencyMs / 1000).toFixed(1)}s` : `${Math.round(latencyMs)}ms`}
            </span>
          )}
        </span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="space-y-2 border-t border-[#E5DFD5] px-3 py-2.5">
          {parts.map((part, idx) => {
            const isError =
              part.state === 'output-error' ||
              Boolean(part.errorText) ||
              (part.output &&
                typeof part.output === 'object' &&
                ((part.output as Record<string, unknown>).isError === true ||
                  (part.output as Record<string, unknown>).ok === false));

            return (
              <div
                key={part.toolCallId ?? `${part.toolName}-${idx}`}
                className="rounded-lg border border-[#E5DFD5] bg-white p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-[#20251F]">
                      {idx + 1}. {TOOL_LABELS[part.toolName] ?? part.toolName}
                    </span>
                    <span className="ml-2 font-mono text-[10px] text-[#555952]">
                      ({part.toolName})
                    </span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      isError
                        ? 'bg-[#FFE4E6] text-[#9F1239]'
                        : 'bg-[#E9F5EE] text-[#214E3A]'
                    }`}
                  >
                    {isError ? (
                      <AlertCircle className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    )}
                    {isError ? 'Blocked / Error' : 'Verified'}
                  </span>
                </div>

                {part.input !== undefined && (
                  <pre className="mt-1.5 overflow-x-auto rounded bg-[#FAF8F4] p-1.5 font-mono text-[11px] text-[#555952]">
                    {JSON.stringify(part.input)}
                  </pre>
                )}

                <p className="mt-1.5 text-[11px] text-[#20251F]">
                  {part.errorText ? part.errorText : summarizeOutput(part.output)}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
