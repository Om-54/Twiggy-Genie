'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#20251F]/50 backdrop-blur-[2px] sm:items-center sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl border border-[#E5DFD5] bg-[#FAF8F4] p-5 text-[#20251F] shadow-2xl sm:max-w-lg sm:rounded-3xl animate-slide-up">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#20251F]/15 sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3 border-b border-[#E5DFD5] pb-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#20251F]">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#57534E]">{subtitle}</p>}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#E5DFD5] bg-white text-[#20251F] transition hover:bg-[#F3EFE7]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="pt-4">{children}</div>
      </div>
    </div>
  );
}
