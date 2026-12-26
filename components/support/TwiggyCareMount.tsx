'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { TwiggyCareIcon } from './TwiggyCareIcon';

const LazyTwiggyCareWidget = dynamic(() => import('./TwiggyCareWidget'), {
  ssr: false,
});

const noopSubscribe = () => () => {};
function useIsHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
}

function hasSavedActiveGuide(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(sessionStorage.getItem('tg_care_active_guide_v1'));
  } catch {
    return false;
  }
}

/**
 * Lightweight mount for Twiggy Care across screens.
 * Waits for client hydration (so early clicks never hit an unhydrated SSR button),
 * prefetches the interactive chat chunk cleanly after mount, and renders Twiggy Care.
 */
export function TwiggyCareMount() {
  const pathname = usePathname() || '/';
  const hydrated = useIsHydrated();
  const [activated, setActivated] = useState(false);
  const [resumedFromGuide, setResumedFromGuide] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);

  useEffect(() => {
    if (!hydrated) return;
    const rafId = requestAnimationFrame(() => {
      if (hasSavedActiveGuide()) {
        setResumedFromGuide(true);
        setActivated(true);
      }
      // Warm up the Care widget chunk silently once hydrated so first click opens immediately
      void import('./TwiggyCareWidget');
    });
    return () => cancelAnimationFrame(rafId);
  }, [hydrated]);

  if (!hydrated) {
    return null;
  }

  const launcherOffsetClass =
    pathname.startsWith('/genie') || pathname.startsWith('/restaurants') || pathname === '/cart'
      ? 'bottom-[84px] right-4 sm:right-5'
      : 'bottom-5 right-4 sm:right-5';

  if (!activated) {
    return (
      <button
        type="button"
        onClick={() => setActivated(true)}
        aria-label="Open Twiggy Care support assistant"
        title="Twiggy Care — A little help, whenever you need it"
        className={`fixed ${launcherOffsetClass} z-40 inline-flex h-13 w-13 sm:h-14 sm:w-14 cursor-pointer items-center justify-center rounded-2xl border border-[#20251F]/12 bg-white shadow-[0_10px_28px_rgba(32,37,31,0.18)] transition duration-150 hover:-translate-y-0.5 hover:shadow-[0_14px_32px_rgba(32,37,31,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C44517] focus-visible:ring-offset-2 motion-reduce:transition-none animate-fade-in`}
      >
        <TwiggyCareIcon size={34} />
        {hasUnread && (
          <span
            aria-label="Unread support message"
            className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-[#C44517] ring-2 ring-white"
          />
        )}
      </button>
    );
  }

  return (
    <LazyTwiggyCareWidget
      initialOpen={!resumedFromGuide}
      onUnreadChange={setHasUnread}
    />
  );
}
