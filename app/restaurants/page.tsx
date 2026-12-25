'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Clock, Search, Store, Star } from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import { SafetyPassportBadge } from '@/components/safety-passport';
import { SmartRescuePanel } from '@/components/smart-rescue';
import { Button, Card, Input, Select, StatusPill } from '@/components/ui/primitives';
import type { SearchRestaurantsResponse } from '@/lib/commerce/types';
import { CITIES, DIETARY_MODES, type CityName } from '@/lib/database/types';

const FILTER_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;

const CUISINES = [
  '',
  'South Indian',
  'North Indian',
  'Chinese',
  'Biryani',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
] as const;

function RestaurantsExplorerInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCity = (searchParams.get('city') as CityName | null) ?? '';

  const [city, setCity] = useState<string>(initialCity);
  const [cuisine, setCuisine] = useState<string>('');
  const [query, setQuery] = useState<string>('');
  const [openOnly, setOpenOnly] = useState<boolean>(true);
  const [jainOnly, setJainOnly] = useState<boolean>(false);
  const [diet, setDiet] = useState<string>('');
  const [excludeAllergen, setExcludeAllergen] = useState<string>('');
  const [minRating, setMinRating] = useState<string>('');
  const [maxBudget, setMaxBudget] = useState<string>('');
  const [maxEta, setMaxEta] = useState<string>('');
  const [minSpice, setMinSpice] = useState<string>('');

  const [data, setData] = useState<SearchRestaurantsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [cartFeedback, setCartFeedback] = useState<string | null>(null);

  const runSearch = useCallback(
    async (overrides?: { maxBudget?: string; maxEta?: string }) => {
      setLoading(true);
      setError(null);
      try {
        const sp = new URLSearchParams();
        if (city) sp.set('city', city);
        if (cuisine) sp.set('cuisine', cuisine);
        if (diet) sp.set('diet', diet);
        if (excludeAllergen) sp.set('allergens', excludeAllergen);
        if (minRating.trim()) sp.set('min_rating', minRating.trim());
        if (query.trim()) sp.set('q', query.trim());
        sp.set('open_only', String(openOnly));
        if (jainOnly) sp.set('jain', 'true');
        const effBudget = overrides?.maxBudget ?? maxBudget;
        const effEta = overrides?.maxEta ?? maxEta;
        if (effBudget.trim()) sp.set('max_budget', effBudget.trim());
        if (effEta.trim()) sp.set('max_eta', effEta.trim());
        if (minSpice.trim()) sp.set('min_spice', minSpice.trim());

        const res = await fetch(`/api/restaurants?${sp.toString()}`);
        const json = await res.json();
        if (!res.ok || !json.ok) {
          setError(json.message ?? 'Search failed.');
          return;
        }
        setData(json as SearchRestaurantsResponse);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to search restaurants.');
      } finally {
        setLoading(false);
      }
    },
    [city, cuisine, diet, excludeAllergen, minRating, query, openOnly, jainOnly, maxBudget, maxEta, minSpice]
  );

  useEffect(() => {
    let active = true;
    const sp = new URLSearchParams();
    if (city) sp.set('city', city);
    if (cuisine) sp.set('cuisine', cuisine);
    if (diet) sp.set('diet', diet);
    if (excludeAllergen) sp.set('allergens', excludeAllergen);
    if (minRating.trim()) sp.set('min_rating', minRating.trim());
    if (query.trim()) sp.set('q', query.trim());
    sp.set('open_only', String(openOnly));
    if (jainOnly) sp.set('jain', 'true');
    if (maxBudget.trim()) sp.set('max_budget', maxBudget.trim());
    if (maxEta.trim()) sp.set('max_eta', maxEta.trim());
    if (minSpice.trim()) sp.set('min_spice', minSpice.trim());

    fetch(`/api/restaurants?${sp.toString()}`)
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (!active) return;
        if (!ok || !json.ok) {
          setError(json.message ?? 'Search failed.');
          return;
        }
        setData(json as SearchRestaurantsResponse);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to search restaurants.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [city, cuisine, diet, excludeAllergen, minRating, query, openOnly, jainOnly, maxBudget, maxEta, minSpice]);

  async function handleSelectRescueDish(dishId: string) {
    setBusyDishId(dishId);
    setCartFeedback(null);
    try {
      const res = await fetch('/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add', dish_id: dishId, quantity: 1 }),
      });
      const json = await res.json();
      if (res.status === 401) {
        router.push('/login?next=/restaurants');
        return;
      }
      if (!res.ok || !json.ok) {
        setCartFeedback(json.message ?? 'Unable to add dish to cart.');
        return;
      }
      setCartFeedback(`Added ${dishId} to your cart! View Cart or continue browsing.`);
    } finally {
      setBusyDishId(null);
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#1C1917]">
            Restaurant & Safety Explorer
          </h1>
          <p className="text-sm text-[#57534E]">
            Browse verified menus across all 120 kitchens with deterministic Safety Passports and Pareto Smart Rescue.
          </p>
        </div>
        <Link href="/genie">
          <Button variant="outline">Ask Genie AI Instead</Button>
        </Link>
      </div>

      {/* Filters */}
      <Card className="mb-6 p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch();
          }}
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7"
        >
          <Select value={city} onChange={(e) => setCity(e.target.value)} aria-label="Filter city">
            <option value="">Profile / Default City</option>
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>

          <Select value={cuisine} onChange={(e) => setCuisine(e.target.value)} aria-label="Filter cuisine">
            <option value="">All Cuisines</option>
            {CUISINES.filter(Boolean).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>

          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Dish or restaurant..."
            aria-label="Search dish or restaurant"
          />

          <Input
            type="number"
            min={50}
            value={maxBudget}
            onChange={(e) => setMaxBudget(e.target.value)}
            placeholder="Max ₹ (e.g. 300)"
            aria-label="Max budget rupees"
          />

          <Input
            type="number"
            min={5}
            value={maxEta}
            onChange={(e) => setMaxEta(e.target.value)}
            placeholder="Max ETA min"
            aria-label="Max ETA minutes"
          />

          <Select
            value={minSpice}
            onChange={(e) => setMinSpice(e.target.value)}
            aria-label="Minimum spice"
          >
            <option value="">Any Spice</option>
            <option value="0">Mild (0+)</option>
            <option value="2">Medium (2+)</option>
            <option value="3">Spicy (3+)</option>
            <option value="4">Hot (4+)</option>
          </Select>

          <Button type="submit">
            <Search className="h-4 w-4" />
            Search
          </Button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
          <Select
            value={diet}
            onChange={(e) => setDiet(e.target.value)}
            aria-label="Dietary filter"
            className="w-auto min-w-[140px]"
          >
            <option value="">Profile Diet</option>
            {DIETARY_MODES.map((mode) => (
              <option key={mode} value={mode}>
                Diet: {mode}
              </option>
            ))}
          </Select>

          <Select
            value={excludeAllergen}
            onChange={(e) => setExcludeAllergen(e.target.value)}
            aria-label="Exclude allergen"
            className="w-auto min-w-[155px]"
          >
            <option value="">+ Exclude Allergen</option>
            {FILTER_ALLERGENS.map((a) => (
              <option key={a} value={a}>
                No {a.replace('_', ' ')}
              </option>
            ))}
          </Select>

          <Select
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            aria-label="Minimum rating"
            className="w-auto min-w-[130px]"
          >
            <option value="">Any Rating</option>
            <option value="4.0">Rating 4.0+</option>
            <option value="4.3">Rating 4.3+</option>
            <option value="4.5">Rating 4.5+</option>
          </Select>

          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-[#1C1917]">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
              className="accent-[#EA580C]"
            />
            Open kitchens only
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-[#1C1917]">
            <input
              type="checkbox"
              checked={jainOnly}
              onChange={(e) => setJainOnly(e.target.checked)}
              className="accent-[#EA580C]"
            />
            Jain-friendly dishes only
          </label>
          {data && (
            <span className="font-mono text-[#57534E]">
              City: {data.city} • {data.totalRestaurantsMatched} kitchen(s) matched
            </span>
          )}
        </div>
      </Card>

      {cartFeedback && (
        <div
          role="status"
          className="mb-4 flex items-center justify-between rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] px-4 py-2.5 text-xs font-medium text-[#166534]"
        >
          <span>{cartFeedback}</span>
          <Link href="/cart" className="font-bold underline">
            Open Cart →
          </Link>
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-xl border border-[#FECDD3] bg-[#FFE4E6] px-4 py-3 text-xs text-[#9F1239]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((k) => (
            <Card key={k} className="h-56 animate-pulse bg-[#F7F3EC] p-5" />
          ))}
        </div>
      ) : data && data.restaurants.length > 0 ? (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {data.restaurants.map((entry) => (
            <Card key={entry.restaurant.id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#57534E]">
                        {entry.restaurant.id}
                      </span>
                      <StatusPill tone={entry.restaurant.is_open ? 'pass' : 'fail'}>
                        {entry.restaurant.is_open ? 'Open' : 'Closed'}
                      </StatusPill>
                    </div>
                    <h2 className="mt-1 font-display text-lg font-bold text-[#1C1917]">
                      {entry.restaurant.name}
                    </h2>
                    <p className="text-xs text-[#57534E]">
                      {entry.restaurant.cuisine} • {entry.restaurant.city} •{' '}
                      {'₹'.repeat(entry.restaurant.price_band)}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F7F3EC] px-2 py-0.5 font-mono text-xs font-semibold">
                    <Star className="h-3 w-3 fill-[#EA580C] text-[#EA580C]" />
                    {entry.restaurant.rating.toFixed(1)}
                  </span>
                </div>

                <p className="mt-2.5 text-xs leading-relaxed text-[#57534E]">
                  {entry.restaurant.sanitized_summary}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#57534E]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-[#EA580C]" />
                    {entry.distanceKm} km (~{entry.estimatedTravelMinutes}m travel)
                  </span>
                  <span className="font-semibold text-[#166534]">
                    {entry.compatibleDishCount} safe dish(es)
                  </span>
                </div>

                {entry.sampleCompatibleDishes[0] && (
                  <div className="mt-3">
                    <SafetyPassportBadge
                      passport={entry.sampleCompatibleDishes[0].safetyPassport}
                      compact
                    />
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-[#F3EDE4]">
                <Link href={`/restaurants/${entry.restaurant.id}`}>
                  <Button variant="secondary" className="w-full" size="sm">
                    <Store className="h-3.5 w-3.5" />
                    Inspect 25-Dish Menu
                  </Button>
                </Link>
              </div>
            </Card>
          ))}
        </div>
      ) : data?.smartRescue ? (
        <SmartRescuePanel
          rescue={data.smartRescue}
          busyDishId={busyDishId}
          onSelectDish={(dishId) => handleSelectRescueDish(dishId)}
          onUpdateFilter={(reply) => {
            const nextB =
              reply.updatedBudgetRupees !== undefined
                ? String(reply.updatedBudgetRupees)
                : maxBudget;
            const nextE =
              reply.updatedMaxEtaMinutes !== undefined
                ? String(reply.updatedMaxEtaMinutes)
                : maxEta;
            setMaxBudget(nextB);
            setMaxEta(nextE);
            runSearch({ maxBudget: nextB, maxEta: nextE });
          }}
        />
      ) : (
        <Card className="p-8 text-center text-sm text-[#57534E]">
          No restaurants matched your current filters.
        </Card>
      )}
    </main>
  );
}

export default function RestaurantsPage() {
  return (
    <div className="min-h-screen bg-[#FFFBF5]">
      <AppHeader />
      <Suspense fallback={<div className="p-10 text-center text-sm text-[#57534E]">Loading restaurants...</div>}>
        <RestaurantsExplorerInner />
      </Suspense>
    </div>
  );
}
