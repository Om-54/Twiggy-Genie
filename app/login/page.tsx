'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, ShieldCheck, Sparkles } from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import { Button, Card, Input, StatusPill } from '@/components/ui/primitives';
import { createSupabaseBrowserClient } from '@/lib/database/supabase-browser';

function LoginFormInner() {
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') || '/genie';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [localPreview, setLocalPreview] = useState(false);

  useEffect(() => {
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
  }, []);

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
      if (!useLocalPreview) {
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
    <div className="mx-auto grid max-w-4xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-12 md:items-stretch">
      <div className="flex flex-col justify-between rounded-2xl bg-gradient-to-br from-[#EA580C] to-[#FB7185] p-7 text-white md:col-span-5">
        <div>
          <StatusPill tone="accent" className="border-white/30 bg-white/20 text-white">
            <Sparkles className="h-3 w-3" />
            Genie Safety Auth
          </StatusPill>
          <h1 className="mt-4 font-display text-2xl font-extrabold">
            Welcome back to Twiggy Genie
          </h1>
          <p className="mt-2 text-sm text-white/90">
            Your dietary mode, allergen rules, live cart, and confirmation receipts stay isolated
            to your authenticated session via PostgreSQL Row-Level Security.
          </p>
        </div>

        <div className="mt-8 rounded-xl bg-white/15 p-4 text-xs backdrop-blur-xs">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-4 w-4" />
            Example Verified Safety Receipt
          </div>
          <p className="mt-1.5 text-white/90">
            No listed allergen match • Server-calculated ₹ totals • Single-use order confirmations
          </p>
        </div>
      </div>

      <Card className="p-7 md:col-span-7">
        <h2 className="font-display text-xl font-bold">Sign in to your account</h2>
        <p className="mt-1 text-sm text-[#57534E]">
          Continue to Genie AI Workspace or track simulated orders.
        </p>

        {localPreview && (
          <div className="mt-4 rounded-2xl border border-[#FED7AA] bg-[#FFF0E5] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#9A3412]">
              Local Preview Demo Access (Development Only)
            </p>
            <p className="mt-1 text-xs text-[#57534E]">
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
              <Sparkles className="h-4 w-4" />
              Try Demo as Omprakash (Pune)
            </Button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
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
            <label htmlFor="login-password" className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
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
              className="rounded-xl border border-[#FECDD3] bg-[#FFE4E6] px-3.5 py-2.5 text-xs font-medium text-[#9F1239]"
            >
              {error}
            </div>
          )}

          <Button type="submit" className="w-full" size="lg" disabled={loading}>
            <ShieldCheck className="h-4 w-4" />
            {loading ? 'Signing in...' : 'Sign in'}
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-[#57534E]">
          New to Twiggy Genie?{' '}
          <Link href="/signup" className="font-semibold text-[#EA580C] hover:underline">
            Create an account
          </Link>
        </p>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-[#FFFBF5]">
      <AppHeader />
      <Suspense fallback={<div className="p-12 text-center text-sm text-[#57534E]">Loading sign-in...</div>}>
        <LoginFormInner />
      </Suspense>
    </div>
  );
}
