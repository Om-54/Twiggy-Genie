'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Terminal, CheckCircle2, AlertCircle } from 'lucide-react';

export interface ToolTracePart {
  toolCallId?: string;
  toolName: string;
  state?: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
}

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
    return `Stage-2 confirmation required (₹${String(sc.total_rupees ?? '')} > ₹2,000)`;
  }
  if (Array.isArray(sc.restaurants)) {
    const rescue = sc.smartRescue ? ' • Smart Rescue triggered' : '';
    return `${sc.restaurants.length} restaurant(s), ${
      Array.isArray(sc.topMatchingDishes) ? sc.topMatchingDishes.length : 0
    } dish match(es)${rescue}`;
  }
  if (Array.isArray(sc.dishes)) {
    return `Menu loaded (${sc.dishes.length} dishes, ${String(sc.compatibleDishesCount ?? 0)} compatible)`;
  }
  if (typeof sc.confirmation_id === 'string') {
    return `Preview ready • ₹${String(sc.total_rupees ?? 0)} • confirmation_id issued`;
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
}: {
  parts: ToolTracePart[];
}) {
  const [open, setOpen] = useState(false);
  if (parts.length === 0) return null;

  return (
    <div className="mb-2.5 rounded-xl border border-[#E7E0D6] bg-[#F7F3EC] text-xs">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left font-medium text-[#57534E] hover:text-[#1C1917]"
      >
        <span className="flex items-center gap-1.5">
          <Terminal className="h-3.5 w-3.5 text-[#EA580C]" aria-hidden="true" />
          <span>MCP Tool Trace ({parts.length} call{parts.length > 1 ? 's' : ''})</span>
        </span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="space-y-2 border-t border-[#E7E0D6] px-3 py-2.5">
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
                className="rounded-lg border border-[#E7E0D6] bg-white p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[#1C1917]">
                    {idx + 1}. {part.toolName}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                      isError ? 'text-[#9F1239]' : 'text-[#166534]'
                    }`}
                  >
                    {isError ? (
                      <AlertCircle className="h-3 w-3" />
                    ) : (
                      <CheckCircle2 className="h-3 w-3" />
                    )}
                    {isError ? 'Blocked / Error' : 'Verified'}
                  </span>
                </div>

                {part.input !== undefined && (
                  <pre className="mt-1 overflow-x-auto rounded bg-[#F7F3EC] p-1.5 font-mono text-[11px] text-[#57534E]">
                    {JSON.stringify(part.input)}
                  </pre>
                )}

                <p className="mt-1 text-[11px] text-[#1C1917]">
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
