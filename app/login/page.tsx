'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Lock, Sparkles } from 'lucide-react';
import { ContinueWithGoogleButton } from '@/components/auth/ContinueWithGoogleButton';
import { AppHeader } from '@/components/nav/AppHeader';
import { Button, Card, Input, StatusPill } from '@/components/ui/primitives';
import { createSupabaseBrowserClient } from '@/lib/database/supabase-browser';

function LoginFormInner() {
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') || '/genie';
  const safeNext =
    nextPath.startsWith('/') && !nextPath.startsWith('//') && !nextPath.startsWith('/\\')
      ? nextPath
      : '/genie';
  const oauthErrorCode = searchParams.get('error');
  const oauthErrorMsg = searchParams.get('message');
  const initialOAuthError =
    oauthErrorCode === 'oauth_cancelled'
      ? 'Google sign-in was cancelled before completing authorization.'
      : oauthErrorCode === 'oauth_invalid_callback'
        ? 'Invalid or expired sign-in callback. Please try again.'
        : oauthErrorCode === 'oauth_exchange_failed'
          ? 'Unable to complete Google sign-in session. Please try again or use email login.'
          : oauthErrorCode === 'oauth_provider_error'
            ? oauthErrorMsg || 'Google authentication returned an error. Please try again.'
            : null;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(initialOAuthError);
  const [loading, setLoading] = useState(false);
  const hasPublicSupabase = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const [localPreview, setLocalPreview] = useState(false);

  useEffect(() => {
    if (hasPublicSupabase) return;
    let active = true;
    fetch('/api/health')
      .then((res) => res.json())
      .then((json) => {
        if (active && json.local_preview) {
          setLocalPreview(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [hasPublicSupabase]);

  async function handleDemoLogin() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/local/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'demo' }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.message ?? 'Unable to start local demo session.');
        return;
      }
      const safeNext =
        nextPath.startsWith('/') && !nextPath.startsWith('//') && !nextPath.startsWith('/\\')
          ? nextPath
          : '/genie';
      window.location.assign(new URL(safeNext, window.location.origin).href);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start local demo session.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      let useLocalPreview = localPreview;
      if (!useLocalPreview && !hasPublicSupabase) {
        const healthRes = await fetch('/api/health').catch(() => null);
        const healthJson = healthRes?.ok ? await healthRes.json().catch(() => null) : null;
        if (healthJson?.local_preview) {
          useLocalPreview = true;
          setLocalPreview(true);
        }
      }

      if (useLocalPreview) {
        const res = await fetch('/api/local/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'login',
            email: email.trim(),
            password,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.ok) {
          setError(json.message ?? 'Invalid email or password.');
          return;
        }
      } else {
        const supabase = createSupabaseBrowserClient();
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (signInErr) {
          setError(signInErr.message);
          return;
        }
      }

      const safeNext =
        nextPath.startsWith('/') && !nextPath.startsWith('//') && !nextPath.startsWith('/\\')
          ? nextPath
          : '/genie';
      window.location.assign(new URL(safeNext, window.location.origin).href);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in right now.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto grid max-w-4xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-12 md:items-stretch">
      <div className="flex flex-col justify-between overflow-hidden rounded-3xl bg-[#214E3A] p-7 text-white shadow-sm md:col-span-5">
        <div>
          <StatusPill tone="warn" className="border-white/25 bg-[#153527] text-[#FDE8B0]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Welcome Back
          </StatusPill>
          <h1 className="mt-4 font-display text-2xl font-extrabold leading-tight">
            Food ordering tailored to your diet &amp; allergies
          </h1>
          <p className="mt-2 text-sm text-white/85">
            Your dietary mode, listed allergen protections, live cart, and order receipts
            stay private to your account.
          </p>

          <div className="relative mt-5 aspect-[4/3] overflow-hidden rounded-2xl border border-white/15">
            <Image
              src="/images/food/north-indian-veg.webp"
              alt="Representative North Indian paneer curry and garlic naan spread"
              fill
              sizes="320px"
              className="object-cover"
            />
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-white/15 bg-white/10 p-3.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#FDE8B0]">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Verified Safety Receipt
          </div>
          <p className="mt-1 text-white/85">
            No listed allergen match • Server-calculated ₹ totals • Extra check over ₹2,000
          </p>
        </div>
      </div>

      <Card className="p-7 sm:p-8 md:col-span-7">
        <h2 className="font-display text-2xl font-extrabold text-[#20251F]">
          Sign in to your account
        </h2>
        <p className="mt-1 text-sm text-[#555952]">
          Continue ordering with Genie or track your simulated deliveries.
        </p>

        <div className="mt-5">
          <ContinueWithGoogleButton
            nextPath={safeNext}
            mode="login"
            disabled={loading}
            onError={setError}
          />
        </div>

        {localPreview && (
          <div className="mt-4 rounded-2xl border border-[#F3B64C] bg-[#FFF5E2] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#20251F]">
              Local Preview Demo Access (Development Only)
            </p>
            <p className="mt-1 text-xs text-[#555952]">
              Pre-configured profile: <strong>Omprakash</strong> • <strong>Pune</strong> •{' '}
              <strong>Vegetarian</strong> • <strong>Budget ₹500</strong> •{' '}
              <strong>Allergen: Peanut</strong>
            </p>
            <Button
              type="button"
              className="mt-3 w-full"
              disabled={loading}
              onClick={handleDemoLogin}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Try Demo as Omprakash (Pune)
            </Button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" data-care-target="login-form">
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-xs font-bold text-[#20251F]">
              Email address
            </label>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1.5 block text-xs font-bold text-[#20251F]">
              Password
            </label>
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECDD3] bg-[#FFE4E6] px-3.5 py-2.5 text-xs font-semibold text-[#9F1239]"
            >
              {error}
            </div>
          )}

          <Button type="submit" className="w-full" size="lg" disabled={loading}>
            <Lock className="h-4 w-4" aria-hidden="true" />
            {loading ? 'Signing in...' : 'Sign in'}
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-[#555952]">
          New to Twiggy Genie?{' '}
          <Link href="/signup" className="font-bold text-[#B84014] hover:underline">
            Create an account
          </Link>
        </p>
      </Card>
    </main>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-[#FAF8F4]">
      <AppHeader />
      <Suspense fallback={<div className="p-12 text-center text-sm text-[#555952]">Loading sign-in...</div>}>
        <LoginFormInner />
      </Suspense>
    </div>
  );
}
