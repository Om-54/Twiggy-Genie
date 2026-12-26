'use client';

import React, { useEffect } from 'react';
import { RotateCcw, X } from 'lucide-react';

export interface UndoToastProps {
  visible: boolean;
  message: string;
  durationMs?: number;
  onUndo: () => void;
  onDismiss: () => void;
  busy?: boolean;
}

export function UndoToast({
  visible,
  message,
  durationMs = 4200,
  onUndo,
  onDismiss,
  busy = false,
}: UndoToastProps) {
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(timer);
  }, [visible, durationMs, onDismiss]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 md:bottom-6 animate-slide-up"
    >
      <div className="overflow-hidden rounded-2xl border border-[#20251F]/20 bg-[#20251F] text-[#FAF8F4] shadow-xl">
        <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
          <span className="truncate font-medium">{message}</span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={onUndo}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-xl bg-[#F3B64C] px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-[#20251F] transition hover:brightness-95 active:scale-[0.98] disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Undo
            </button>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={onDismiss}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[#FAF8F4]/70 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="h-0.5 w-full bg-white/10">
          <div
            className="h-full bg-[#F3B64C] origin-left motion-reduce:hidden"
            style={{
              animation: `twiggy-shrink-x ${durationMs}ms linear forwards`,
            }}
          />
        </div>
      </div>
    </div>
  );
}
