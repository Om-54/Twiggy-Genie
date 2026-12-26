'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { ContinueWithGoogleButton } from '@/components/auth/ContinueWithGoogleButton';
import { AppHeader } from '@/components/nav/AppHeader';
import { Button, Card, Input, Select, StatusPill } from '@/components/ui/primitives';
import { formatAllergenLabel, formatDietLabel } from '@/lib/commerce/formatters';
import { createSupabaseBrowserClient } from '@/lib/database/supabase-browser';
import { CITIES, DIETARY_MODES, type CityName, type DietaryMode } from '@/lib/database/types';

const CANONICAL_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;

export default function SignupPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState<CityName>('Bengaluru');
  const [diet, setDiet] = useState<DietaryMode>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState<string>('400');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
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

  function toggleAllergen(tag: string) {
    setAllergens((prev) =>
      prev.includes(tag) ? prev.filter((a) => a !== tag) : [...prev, tag]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const parsedBudget = Number(budget);
      const cleanBudget =
        Number.isFinite(parsedBudget) && parsedBudget > 0 ? Math.trunc(parsedBudget) : null;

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
            mode: 'signup',
            name: name.trim() || 'Foodie',
            email: email.trim(),
            password,
            city,
            diet,
            allergens,
            default_budget: cleanBudget,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.ok) {
          setError(json.message ?? 'Unable to create local preview account.');
          return;
        }
        window.location.assign(new URL('/genie', window.location.origin).href);
        return;
      }

      const supabase = createSupabaseBrowserClient();
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            name: name.trim() || 'Foodie',
            city,
            diet,
          },
          emailRedirectTo:
            typeof window !== 'undefined'
              ? `${window.location.origin}/auth/callback`
              : undefined,
        },
      });

      if (signUpErr) {
        setError(signUpErr.message);
        return;
      }

      if (data.session) {
        const parsedBudget = Number(budget);
        await fetch('/api/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim() || 'Foodie',
            city,
            diet,
            allergens,
            default_budget:
              Number.isFinite(parsedBudget) && parsedBudget > 0
                ? Math.trunc(parsedBudget)
                : null,
            delivery_address: `${city} City Center`,
          }),
        });

        window.location.assign(new URL('/genie', window.location.origin).href);
        return;
      }

      setInfo(
        'Account created! Check your email for the confirmation link before signing in.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF8F4]">
      <AppHeader />
      <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <Card className="p-7">
          <StatusPill tone="pass">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Create Your Safety Profile
          </StatusPill>
          <h1 className="mt-3 font-display text-2xl font-extrabold text-[#20251F]">
            Create your Twiggy Genie account
          </h1>
          <p className="mt-1 text-sm text-[#555952]">
            Set your city, dietary rule, and allergies once so every recommendation checks your safety automatically.
          </p>

          <div className="mt-5">
            <ContinueWithGoogleButton
              nextPath="/genie"
              mode="signup"
              disabled={loading}
              onError={setError}
            />
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="signup-name" className="mb-1.5 block text-xs font-semibold">
                  Full name
                </label>
                <Input
                  id="signup-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Mehta"
                />
              </div>
              <div>
                <label htmlFor="signup-email" className="mb-1.5 block text-xs font-semibold">
                  Email address
                </label>
                <Input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="aarav@example.com"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="signup-password" className="mb-1.5 block text-xs font-semibold">
                  Password (min 6 characters)
                </label>
                <Input
                  id="signup-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>

              <div>
                <label htmlFor="signup-budget" className="mb-1.5 block text-xs font-semibold">
                  Default budget (₹)
                </label>
                <Input
                  id="signup-budget"
                  type="number"
                  min={50}
                  max={50000}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="signup-city" className="mb-1.5 block text-xs font-semibold">
                  Home City
                </label>
                <Select
                  id="signup-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value as CityName)}
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label htmlFor="signup-diet" className="mb-1.5 block text-xs font-bold text-[#20251F]">
                  Dietary Preference
                </label>
                <Select
                  id="signup-diet"
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as DietaryMode)}
                >
                  {DIETARY_MODES.map((d) => (
                    <option key={d} value={d}>
                      {formatDietLabel(d)} ({d})
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div>
              <span className="mb-2 block text-xs font-bold text-[#20251F]">
                Allergens to exclude
              </span>
              <div className="flex flex-wrap gap-2">
                {CANONICAL_ALLERGENS.map((tag) => {
                  const selected = allergens.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleAllergen(tag)}
                      className={`min-h-[36px] cursor-pointer rounded-full border px-3.5 py-1 text-xs font-bold transition ${
                        selected
                          ? 'border-[#9F1239] bg-[#FFE4E6] text-[#9F1239]'
                          : 'border-[#E5DFD5] bg-[#FAF8F4] text-[#555952] hover:border-[#20251F]'
                      }`}
                    >
                      {formatAllergenLabel(tag)}
                      {selected ? ' ✓' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[#FECDD3] bg-[#FFE4E6] px-3.5 py-2.5 text-xs font-semibold text-[#9F1239]"
              >
                {error}
              </div>
            )}

            {info && (
              <div
                role="status"
                className="rounded-xl border border-[#214E3A]/20 bg-[#E9F5EE] px-3.5 py-2.5 text-xs font-semibold text-[#214E3A]"
              >
                {info}
              </div>
            )}

            <Button type="submit" className="w-full" size="lg" disabled={loading}>
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {loading ? 'Creating account...' : 'Create Account & Open Genie'}
            </Button>
          </form>

          <p className="mt-6 text-center text-xs text-[#555952]">
            Already registered?{' '}
            <Link href="/login" className="font-bold text-[#B84014] hover:underline">
              Sign in here
            </Link>
          </p>
        </Card>
      </main>
    </div>
  );
}
