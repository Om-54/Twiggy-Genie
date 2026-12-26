'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Lock,
  MapPin,
  Save,
  Sparkles,
} from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import {
  Button,
  Card,
  Input,
  Select,
  SkeletonCard,
  StatusPill,
} from '@/components/ui/primitives';
import { formatAllergenLabel, formatDietLabel } from '@/lib/commerce/formatters';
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

const CITY_CENTROIDS: Record<CityName, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.96801, lng: 77.5871 },
  Chennai: { lat: 13.06893, lng: 80.27467 },
  Delhi: { lat: 28.62248, lng: 77.21457 },
  Hyderabad: { lat: 17.38923, lng: 78.48036 },
  Mumbai: { lat: 19.05897, lng: 72.87822 },
  Pune: { lat: 18.51159, lng: 73.87447 },
};

function ProfilePageInner() {
  const searchParams = useSearchParams();
  const isOnboardingParam = searchParams.get('onboarding') === '1';
  const rawNext = searchParams.get('next');
  const safeNext =
    rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//') && !rawNext.startsWith('/\\')
      ? rawNext
      : '/genie';

  const [loading, setLoading] = useState(true);
  const [needsOnboarding, setNeedsOnboarding] = useState(isOnboardingParam);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState<CityName>('Bengaluru');
  const [diet, setDiet] = useState<DietaryMode>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [customAllergen, setCustomAllergen] = useState('');
  const [defaultBudget, setDefaultBudget] = useState('');
  const [maxEtaMinutes, setMaxEtaMinutes] = useState('');
  const [spiceMin, setSpiceMin] = useState('');
  const [spiceMax, setSpiceMax] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLat, setDeliveryLat] = useState('');
  const [deliveryLng, setDeliveryLng] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/profile')
      .then((res) => res.json())
      .then((data) => {
        if (data.ok && data.profile) {
          const p = data.profile;
          setName(p.name ?? '');
          setEmail(p.email ?? '');
          setCity((p.city as CityName) ?? 'Bengaluru');
          setDiet((p.diet as DietaryMode) ?? 'veg');
          setAllergens(Array.isArray(p.allergens) ? p.allergens : []);
          setDefaultBudget(p.default_budget != null ? String(p.default_budget) : '');
          setMaxEtaMinutes(p.max_eta_minutes != null ? String(p.max_eta_minutes) : '');
          setSpiceMin(p.spice_min != null ? String(p.spice_min) : '');
          setSpiceMax(p.spice_max != null ? String(p.spice_max) : '');
          setDeliveryAddress(p.delivery_address ?? '');
          setDeliveryLat(p.delivery_lat != null ? String(p.delivery_lat) : '');
          setDeliveryLng(p.delivery_lng != null ? String(p.delivery_lng) : '');
          setNeedsOnboarding(Boolean(data.needs_onboarding || isOnboardingParam));
        }
      })
      .finally(() => setLoading(false));
  }, [isOnboardingParam]);

  function toggleAllergen(tag: string) {
    setAllergens((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  }

  function addCustomAllergen() {
    const clean = customAllergen.trim().toLowerCase();
    if (!clean) return;
    if (!allergens.includes(clean)) {
      setAllergens((prev) => [...prev, clean]);
    }
    setCustomAllergen('');
  }

  const untrackedAllergens = allergens.filter(
    (a) => !(CANONICAL_ALLERGENS as readonly string[]).includes(a.toLowerCase())
  );

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const payload = {
        name: name.trim() || 'User',
        city,
        diet,
        allergens,
        default_budget: defaultBudget.trim() ? Number(defaultBudget) : null,
        max_eta_minutes: maxEtaMinutes.trim() ? Number(maxEtaMinutes) : null,
        spice_min: spiceMin.trim() ? Number(spiceMin) : null,
        spice_max: spiceMax.trim() ? Number(spiceMax) : null,
        delivery_address: deliveryAddress.trim() || `${city} City Center`,
        delivery_lat: deliveryLat.trim() ? Number(deliveryLat) : null,
        delivery_lng: deliveryLng.trim() ? Number(deliveryLng) : null,
      };

      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setFeedback({ type: 'err', text: json.message ?? 'Failed saving preferences.' });
        return;
      }

      const wasOnboarding = needsOnboarding;
      setNeedsOnboarding(false);
      setFeedback({
        type: 'ok',
        text: wasOnboarding
          ? 'Welcome! Your safety rules and delivery preferences are saved — you are ready to explore kitchens or ask Genie.'
          : json.passportsInvalidated
            ? 'Safety profile saved. Your open cart and order preview will re-check automatically.'
            : 'Safety profile and delivery preferences saved.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Save failed.',
      });
    } finally {
      setSaving(false);
    }
  }

  const centroid = CITY_CENTROIDS[city];

  return (
    <div className="min-h-screen bg-[#FAF8F4]">
      <AppHeader />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#20251F] sm:text-3xl">
              Safety Profile &amp; Delivery Preferences
            </h1>
            <p className="mt-0.5 text-sm text-[#555952]">
              Every Safety Passport, Smart Rescue recommendation, and cart update respects these rules automatically.
            </p>
          </div>
          {email && (
            <span className="rounded-full border border-[#E5DFD5] bg-white px-3 py-1 font-mono text-xs text-[#555952]">
              {email}
            </span>
          )}
        </div>

        {needsOnboarding && (
          <div className="mb-6 rounded-2xl border border-[#214E3A]/30 bg-[#E9F5EE] p-4 text-xs text-[#20251F]">
            <div className="flex items-center gap-2 font-bold text-[#214E3A]">
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
              Welcome from Google! Confirm your safety rules before ordering
            </div>
            <p className="mt-1 leading-relaxed text-[#20251F]/85">
              We never guess dietary restrictions or food allergies for new Google sign-ins. Confirm your city, dietary mode, any listed allergens, delivery address, and default budget below.
            </p>
          </div>
        )}

        <div className="mb-6 flex items-center gap-2 rounded-2xl border border-[#F3B64C] bg-[#FFF5E2] px-4 py-3 text-xs font-semibold text-[#20251F]">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#B84014]" aria-hidden="true" />
          Updating your city, diet, allergens, or budget automatically re-checks any items in your cart for accuracy.
        </div>

        {loading ? (
          <div className="grid gap-6 md:grid-cols-2">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : (
          <form onSubmit={handleSave} className="grid gap-6 md:grid-cols-2">
            {/* Hard Safety Constraints */}
            <Card className="border-[#FECDD3] p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#20251F]">
                  Non-Negotiable Safety Rules
                </h2>
                <StatusPill tone="fail">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Never Relaxed
                </StatusPill>
              </div>
              <p className="mt-1 text-xs text-[#555952]">
                Strictly applied to all kitchen browsing, Genie recommendations, and orders.
              </p>

              <div className="mt-5 space-y-4">
                <div data-care-target="profile-city">
                  <label htmlFor="prof-city" className="mb-1.5 block text-xs font-bold text-[#20251F]">
                    City
                  </label>
                  <Select
                    id="prof-city"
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

                <div data-care-target="profile-diet">
                  <label htmlFor="prof-diet" className="mb-1.5 block text-xs font-bold text-[#20251F]">
                    Dietary Preference
                  </label>
                  <Select
                    id="prof-diet"
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietaryMode)}
                  >
                    {DIETARY_MODES.map((d) => (
                      <option key={d} value={d}>
                        {formatDietLabel(d)} ({d})
                      </option>
                    ))}
                  </Select>
                  <p className="mt-1.5 text-[11px] text-[#555952]">
                    Jain includes strictly Jain-compatible vegetarian dishes. Eggetarian allows veg and egg dishes unless Eggs are listed below.
                  </p>
                </div>

                <div data-care-target="profile-allergens">
                  <span className="mb-2 block text-xs font-bold text-[#20251F]">
                    Allergens to Exclude (7 Tracked Ingredients)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {CANONICAL_ALLERGENS.map((tag) => {
                      const active = allergens.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleAllergen(tag)}
                          className={`min-h-[36px] cursor-pointer rounded-full border px-3.5 py-1 text-xs font-bold transition ${
                            active
                              ? 'border-[#9F1239] bg-[#FFE4E6] text-[#9F1239]'
                              : 'border-[#E5DFD5] bg-[#FAF8F4] text-[#555952] hover:border-[#20251F]'
                          }`}
                        >
                          {formatAllergenLabel(tag)}
                          {active ? ' ✓' : ''}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3 flex gap-2">
                    <Input
                      value={customAllergen}
                      onChange={(e) => setCustomAllergen(e.target.value)}
                      placeholder="Add allergen (e.g. cashews, sesame)"
                      aria-label="Custom allergen"
                    />
                    <Button type="button" variant="secondary" onClick={addCustomAllergen}>
                      Add
                    </Button>
                  </div>

                  {untrackedAllergens.length > 0 && (
                    <div className="mt-3 space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        {untrackedAllergens.map((item) => (
                          <button
                            key={item}
                            type="button"
                            onClick={() => toggleAllergen(item)}
                            className="cursor-pointer rounded-full bg-[#FFE4E6] px-3 py-1 text-xs font-semibold text-[#9F1239]"
                            title="Click to remove"
                          >
                            {item} ×
                          </button>
                        ))}
                      </div>
                      <div className="rounded-xl border border-[#CBD5E1] bg-[#F1F5F9] p-3 text-xs text-[#20251F]">
                        <strong>Extra Caution Active:</strong>{' '}
                        <span className="font-mono">{untrackedAllergens.join(', ')}</span> is
                        outside the 7 standard menu tags. Genie marks affected items as{' '}
                        <em>Unverified</em> to avoid blind checkout.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </Card>

            {/* Flexible Targets & Address */}
            <Card className="p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#20251F]">
                  Flexible Targets &amp; Address
                </h2>
                <StatusPill tone="warn">Smart Rescue Guided</StatusPill>
              </div>
              <p className="mt-1 text-xs text-[#555952]">
                Used as helpful targets — Smart Rescue asks your approval before suggesting higher budgets or times.
              </p>

              <div className="mt-5 space-y-4">
                <div>
                  <label htmlFor="prof-name" className="mb-1.5 block text-xs font-bold text-[#20251F]">
                    Name
                  </label>
                  <Input
                    id="prof-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>

                <div data-care-target="profile-address">
                  <label htmlFor="prof-address" className="mb-1.5 block text-xs font-bold text-[#20251F]">
                    Delivery Address
                  </label>
                  <Input
                    id="prof-address"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder={`${city} City Center`}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div data-care-target="profile-budget">
                    <label htmlFor="prof-budget" className="mb-1.5 block text-xs font-bold text-[#20251F]">
                      Default Budget (₹)
                    </label>
                    <Input
                      id="prof-budget"
                      type="number"
                      min={50}
                      max={100000}
                      value={defaultBudget}
                      onChange={(e) => setDefaultBudget(e.target.value)}
                      placeholder="e.g. 400"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-eta" className="mb-1.5 block text-xs font-bold text-[#20251F]">
                      Max ETA (minutes)
                    </label>
                    <Input
                      id="prof-eta"
                      type="number"
                      min={5}
                      max={240}
                      value={maxEtaMinutes}
                      onChange={(e) => setMaxEtaMinutes(e.target.value)}
                      placeholder="e.g. 30"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="prof-smin" className="mb-1.5 block text-xs font-bold text-[#20251F]">
                      Min Spice (0–5)
                    </label>
                    <Input
                      id="prof-smin"
                      type="number"
                      min={0}
                      max={5}
                      value={spiceMin}
                      onChange={(e) => setSpiceMin(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-smax" className="mb-1.5 block text-xs font-bold text-[#20251F]">
                      Max Spice (0–5)
                    </label>
                    <Input
                      id="prof-smax"
                      type="number"
                      min={0}
                      max={5}
                      value={spiceMax}
                      onChange={(e) => setSpiceMax(e.target.value)}
                      placeholder="5"
                    />
                  </div>
                </div>

                <details className="rounded-xl border border-[#E5DFD5] bg-[#FAF8F4] p-3.5 text-xs">
                  <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-[#20251F]">
                    <span className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[#E85D2A]" aria-hidden="true" />
                      Custom Delivery Coordinates (Optional)
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-[#555952]" aria-hidden="true" />
                  </summary>
                  <div className="mt-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[#555952]">
                      <span className="font-mono">
                        Default {city}: {centroid.lat}, {centroid.lng}
                      </span>
                      <button
                        type="button"
                        className="cursor-pointer font-bold text-[#B84014] hover:underline"
                        onClick={() => {
                          setDeliveryLat('');
                          setDeliveryLng('');
                        }}
                      >
                        Reset to Default
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        aria-label="Custom Latitude"
                        type="number"
                        step="any"
                        value={deliveryLat}
                        onChange={(e) => setDeliveryLat(e.target.value)}
                        placeholder={String(centroid.lat)}
                      />
                      <Input
                        aria-label="Custom Longitude"
                        type="number"
                        step="any"
                        value={deliveryLng}
                        onChange={(e) => setDeliveryLng(e.target.value)}
                        placeholder={String(centroid.lng)}
                      />
                    </div>
                  </div>
                </details>
              </div>
            </Card>

            <div className="md:col-span-2 flex flex-col gap-3">
              {feedback && (
                <div
                  role="status"
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-semibold ${
                    feedback.type === 'ok'
                      ? 'border-[#214E3A]/20 bg-[#E9F5EE] text-[#214E3A]'
                      : 'border-[#FECDD3] bg-[#FFE4E6] text-[#9F1239]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {feedback.text}
                  </span>
                  {feedback.type === 'ok' && isOnboardingParam && (
                    <Link
                      href={safeNext}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#214E3A] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#163628]"
                    >
                      Continue to App
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                disabled={saving}
                data-care-target="profile-save"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {saving ? 'Saving Safety Profile...' : 'Save Safety Profile'}
              </Button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF8F4]">
          <AppHeader />
          <div className="mx-auto max-w-4xl px-4 py-10 text-sm text-[#555952]">
            Loading profile preferences...
          </div>
        </div>
      }
    >
      <ProfilePageInner />
    </Suspense>
  );
}
