'use client';

import React, { useEffect, useSyncExternalStore } from 'react';
import { TwiggyLogo } from '@/components/nav/TwiggyLogo';
import styles from './TwiggyIntro.module.css';

export const TWIGGY_INTRO_STORAGE_KEY = 'twiggy_intro_seen_v1';
const INTRO_DURATION_MS = 2180;
const INTRO_FAILSAFE_MS = 2650;
const SKIP_DURATION_MS = 180;

type IntroPhase = 'playing' | 'skipping' | 'done';

const listeners = new Set<() => void>();
let currentPhase: IntroPhase | null = null;
let skipTimerId: number | null = null;

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function clearDomCurtainFlag() {
  if (typeof document !== 'undefined') {
    delete document.documentElement.dataset.tgIntro;
  }
}

function readClientPhase(): IntroPhase {
  if (typeof window === 'undefined') return 'done';

  const prefersReduced =
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (prefersReduced) {
    clearDomCurtainFlag();
    return 'done';
  }

  if (currentPhase === 'skipping') return 'skipping';

  const attr = document.documentElement.dataset.tgIntro;
  if (attr === 'active' || attr === 'playing') {
    return 'playing';
  }
  return 'done';
}

function subscribeIntroPhase(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function finishIntro() {
  if (skipTimerId !== null && typeof window !== 'undefined') {
    window.clearTimeout(skipTimerId);
    skipTimerId = null;
  }
  clearDomCurtainFlag();
  currentPhase = null;
  emitChange();
}

function triggerSkipIntro(e?: React.MouseEvent) {
  e?.stopPropagation();
  if (readClientPhase() !== 'playing') return;
  currentPhase = 'skipping';
  emitChange();
  skipTimerId = window.setTimeout(() => {
    finishIntro();
  }, SKIP_DURATION_MS);
}

/**
 * Isolated 2.15s cinematic opening signature ("Food meets a little magic") shown once per
 * fresh browser-tab visit to `/`. Renders behind a synchronous pre-paint Ivory curtain so
 * the homepage renders without flashes, restarts, or layout shifts underneath.
 */
export function TwiggyIntro() {
  const phase = useSyncExternalStore(
    subscribeIntroPhase,
    readClientPhase,
    (): IntroPhase => 'done'
  );

  useEffect(() => {
    if (phase !== 'playing') return;

    // Release pre-hydration body::before curtain right after overlay has mounted at z-9999
    if (document.documentElement.dataset.tgIntro === 'active') {
      document.documentElement.dataset.tgIntro = 'playing';
    }

    try {
      window.sessionStorage.setItem(TWIGGY_INTRO_STORAGE_KEY, '1');
    } catch {
      // Storage disabled in strict browsing modes — fail gracefully
    }

    const completeTimer = window.setTimeout(() => {
      finishIntro();
    }, INTRO_DURATION_MS);

    const failsafeTimer = window.setTimeout(() => {
      finishIntro();
    }, INTRO_FAILSAFE_MS);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        triggerSkipIntro();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(completeTimer);
      window.clearTimeout(failsafeTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [phase]);

  if (phase === 'done') {
    return null;
  }

  return (
    <div
      data-testid="twiggy-intro-overlay"
      role="presentation"
      aria-label="Twiggy Genie welcome animation"
      className={`${styles.overlay} ${phase === 'skipping' ? styles.overlaySkipping : ''}`}
    >
      <div aria-hidden="true" className={styles.ambientGlow} />

      <div className={styles.stage} aria-hidden="true">
        {/* Scenes 2 & 3: Handcrafted editorial cloche draw, organic steam ribbons & subtle saffron sparkles */}
        <div className={styles.sketchWrap}>
          <svg viewBox="0 0 48 48" fill="none" className={styles.sketchSvg}>
            {/* Subtle saffron sparkles */}
            <g className={`${styles.sparkle} ${styles.sparkle1}`} transform="translate(11.5, 13.5)">
              <path
                d="M 0 -2.6 Q 0 0 2.6 0 Q 0 0 0 2.6 Q 0 0 -2.6 0 Q 0 0 0 -2.6 Z"
                fill="#F3B64C"
              />
            </g>
            <g className={`${styles.sparkle} ${styles.sparkle2}`} transform="translate(36.5, 12.5) scale(0.9)">
              <path
                d="M 0 -2.6 Q 0 0 2.6 0 Q 0 0 0 2.6 Q 0 0 -2.6 0 Q 0 0 0 -2.6 Z"
                fill="#F3B64C"
              />
            </g>
            <g className={`${styles.sparkle} ${styles.sparkle3}`} transform="translate(24, 1.8) scale(0.85)">
              <path
                d="M 0 -2.6 Q 0 0 2.6 0 Q 0 0 0 2.6 Q 0 0 -2.6 0 Q 0 0 0 -2.6 Z"
                fill="#F3B64C"
              />
            </g>
            <g className={`${styles.sparkle} ${styles.sparkle4}`} transform="translate(38.2, 22.0) scale(0.75)">
              <path
                d="M 0 -2.6 Q 0 0 2.6 0 Q 0 0 0 2.6 Q 0 0 -2.6 0 Q 0 0 0 -2.6 Z"
                fill="#F3B64C"
              />
            </g>

            {/* Organic rising steam curves */}
            <path
              d="M 18.8 14.2 C 17.6 12.1 20.6 10.5 19.8 8.0"
              stroke="#C44517"
              strokeWidth="1.35"
              strokeLinecap="round"
              className={styles.steamLeft}
            />
            <path
              d="M 24.0 10.8 C 22.7 8.4 25.5 6.4 24.2 3.8"
              stroke="#F3B64C"
              strokeWidth="1.45"
              strokeLinecap="round"
              className={styles.steamCenter}
            />
            <path
              d="M 29.2 14.2 C 30.4 12.1 27.4 10.5 28.2 8.0"
              stroke="#C44517"
              strokeWidth="1.35"
              strokeLinecap="round"
              className={styles.steamRight}
            />

            {/* Minimal serving cloche dome, crown finial & platter */}
            <circle
              cx="24"
              cy="14.2"
              r="2.3"
              stroke="#F3B64C"
              strokeWidth="1.45"
              className={styles.crownStroke}
            />
            <path
              d="M 13.5 28.2 A 10.5 10.5 0 0 1 34.5 28.2"
              stroke="#C44517"
              strokeWidth="1.8"
              strokeLinecap="round"
              className={styles.domeStroke}
            />
            <path
              d="M 11.5 31.35 H 36.5"
              stroke="#214E3A"
              strokeWidth="1.7"
              strokeLinecap="round"
              className={styles.platterStroke}
            />
          </svg>
        </div>

        {/* Scenes 4 & 5: Crossfade & reveal into the unmodified TwiggyLogo emblem + wordmark */}
        <div className={styles.brandLockup}>
          <TwiggyLogo size="lg" />
        </div>
      </div>

      {/* Subtle accessible dismiss control */}
      <button
        type="button"
        onClick={triggerSkipIntro}
        aria-label="Skip opening animation"
        className={`${styles.skipButton} cursor-pointer rounded-full border border-[#D8D0C3] bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-[#20251F] shadow-2xs backdrop-blur-xs transition hover:border-[#C44517] hover:text-[#C44517] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C44517] focus-visible:ring-offset-2`}
      >
        Skip
      </button>
    </div>
  );
}
