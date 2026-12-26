'use client';

import React, { useEffect, useState } from 'react';
import { createSupabaseBrowserClient } from '@/lib/database/supabase-browser';

export interface ContinueWithGoogleButtonProps {
  nextPath?: string;
  mode?: 'login' | 'signup';
  disabled?: boolean;
  onError?: (message: string) => void;
}

/**
 * Google-branded PKCE OAuth button (`Continue with Google`).
 * Automatically checks `/api/auth/providers` so unfinished Google OAuth never renders
 * a broken button when external Supabase provider credentials are unconfigured.
 */
export function ContinueWithGoogleButton({
  nextPath = '/genie',
  mode = 'login',
  disabled = false,
  onError,
}: ContinueWithGoogleButtonProps) {
  const [available, setAvailable] = useState(false);
  const [redirecting, setRedirecting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/providers', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json?.google === true) {
          setAvailable(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!available) {
    return null;
  }

  async function handleGoogleClick() {
    setRedirecting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const safeNext =
        nextPath.startsWith('/') && !nextPath.startsWith('//') && !nextPath.startsWith('/\\')
          ? nextPath
          : '/genie';
      const callbackUrl = new URL('/auth/callback', window.location.origin);
      callbackUrl.searchParams.set('next', safeNext);

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: callbackUrl.toString(),
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });

      if (error) {
        onError?.(error.message || 'Unable to start Google sign-in.');
        setRedirecting(false);
      }
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
      setRedirecting(false);
    }
  }

  return (
    <div className="space-y-3" data-care-target="google-oauth-btn">
      <button
        type="button"
        onClick={handleGoogleClick}
        disabled={disabled || redirecting}
        aria-label={mode === 'signup' ? 'Continue with Google to sign up' : 'Continue with Google'}
        className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-3 rounded-2xl border border-[#D8D0C3] bg-white px-4 text-sm font-semibold text-[#1F1F1F] shadow-xs transition hover:border-[#20251F]/35 hover:bg-[#F7F4EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#214E3A] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="shrink-0"
        >
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        <span>{redirecting ? 'Connecting to Google...' : 'Continue with Google'}</span>
      </button>

      <div className="relative flex items-center py-1">
        <div className="grow border-t border-[#E5DFD5]" />
        <span className="mx-3 shrink-0 text-[11px] font-bold uppercase tracking-wider text-[#555952]">
          or with email
        </span>
        <div className="grow border-t border-[#E5DFD5]" />
      </div>
    </div>
  );
}
