'use client';

import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Compass, X } from 'lucide-react';
import type { SupportGuideDefinition } from '@/lib/support/types';

const ALLOWED_GUIDE_TARGET_KEYS = new Set([
  'profile-city',
  'profile-diet',
  'profile-allergens',
  'profile-budget',
  'profile-address',
  'profile-save',
  'restaurants-search',
  'cart-passport',
  'cart-preview-btn',
  'checkout-confirm',
  'orders-list',
  'genie-composer',
  'login-form',
]);

export function GuideSpotlightOverlay({
  guide,
  currentPathname,
  onExit,
}: {
  guide: SupportGuideDefinition | null;
  currentPathname: string;
  onExit: () => void;
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const activeStep = guide?.steps[stepIndex] ?? null;
  const routeMatches = Boolean(guide && activeStep && currentPathname === guide.route);

  useEffect(() => {
    if (!guide || !activeStep || !routeMatches) {
      return;
    }

    if (!ALLOWED_GUIDE_TARGET_KEYS.has(activeStep.target)) {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    let observer: MutationObserver | null = null;
    let mounted = true;

    const locateTarget = (): boolean => {
      const el = document.querySelector(`[data-care-target="${activeStep.target}"]`);
      if (!(el instanceof HTMLElement)) {
        return false;
      }

      const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'center',
      });

      timer = setTimeout(() => {
        if (mounted) setTargetRect(el.getBoundingClientRect());
      }, prefersReduced ? 40 : 260);
      return true;
    };

    const rafId = requestAnimationFrame(() => {
      if (!locateTarget() && typeof MutationObserver !== 'undefined') {
        observer = new MutationObserver(() => {
          if (locateTarget() && observer) {
            observer.disconnect();
            observer = null;
          }
        });
        observer.observe(document.body, { childList: true, subtree: true });
      }
    });

    const updateRect = () => {
      const el = document.querySelector(`[data-care-target="${activeStep.target}"]`);
      if (el instanceof HTMLElement) {
        setTargetRect(el.getBoundingClientRect());
      }
    };
    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', updateRect, true);

    return () => {
      mounted = false;
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      if (timer) clearTimeout(timer);
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', updateRect, true);
    };
  }, [guide, activeStep, routeMatches]);

  useEffect(() => {
    if (!guide) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onExit();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [guide, onExit]);

  if (!guide || !activeStep) return null;

  const isLast = stepIndex >= guide.steps.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={guide.title}
      className="pointer-events-none fixed inset-0 z-50"
    >
      {/* Visual highlight box over exact allowlisted control */}
      {routeMatches && targetRect && (
        <div
          aria-hidden="true"
          className="fixed rounded-2xl border-2 border-[#F3B64C] shadow-[0_0_0_9999px_rgba(32,37,31,0.34)] transition-all duration-200 motion-reduce:transition-none"
          style={{
            top: Math.max(8, targetRect.top - 6),
            left: Math.max(8, targetRect.left - 6),
            width: Math.max(40, targetRect.width + 12),
            height: Math.max(36, targetRect.height + 12),
          }}
        />
      )}

      {/* Accessible floating guide banner positioned opposite the target to prevent occlusion */}
      <div
        className={`pointer-events-auto fixed left-1/2 w-[min(94vw,420px)] -translate-x-1/2 rounded-2xl border border-[#F3B64C] bg-[#20251F] p-4 text-white shadow-2xl animate-slide-up motion-reduce:animate-none ${
          targetRect && typeof window !== 'undefined' && targetRect.bottom > window.innerHeight - 230
            ? 'top-20'
            : 'bottom-5'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#FDE8B0]">
            <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Step {stepIndex + 1} of {guide.steps.length} • {guide.title.replace(/^Show me how:\s*/i, '')}
            </span>
          </div>
          <button
            type="button"
            onClick={onExit}
            aria-label="Exit guided tour"
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white/75 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <h3 className="mt-2 font-display text-sm font-bold text-white">
          {activeStep.title}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-white/85">
          {activeStep.description}
        </p>

        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-xl border border-white/20 px-3 text-xs font-semibold text-white hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onExit}
              className="min-h-[34px] cursor-pointer px-2.5 text-xs font-semibold text-white/75 hover:text-white"
            >
              Exit
            </button>
            <button
              type="button"
              onClick={() => (isLast ? onExit() : setStepIndex((i) => i + 1))}
              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-xl bg-[#F3B64C] px-3.5 text-xs font-extrabold text-[#20251F] transition hover:brightness-95"
            >
              {isLast ? (
                <>
                  Done
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              ) : (
                <>
                  Next
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
