'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Clock,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  X,
} from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import { ScrollReveal } from '@/components/motion/MotionPrimitives';
import { SafetyPassportBadge } from '@/components/safety-passport';
import { SmartRescuePanel } from '@/components/smart-rescue';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { StickyCartBar } from '@/components/ui/StickyCartBar';
import {
  Button,
  buttonVariants,
  Card,
  Input,
  Select,
  SkeletonCard,
  StatusPill,
} from '@/components/ui/primitives';
import { resolveFoodPhoto } from '@/lib/commerce/food-images';
import { formatAllergenLabel, formatDietLabel } from '@/lib/commerce/formatters';
import type { CartViewResponse, SearchRestaurantsResponse } from '@/lib/commerce/types';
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
  'Biryani',
  'North Indian',
  'Street Food',
  'Chinese',
  'Healthy',
  'Desserts',
  'Seafood',
] as const;

function RestaurantsExplorerInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCity = (searchParams.get('city') as CityName | null) ?? '';
  const initialCuisine = searchParams.get('cuisine') ?? '';
  const initialQuery = searchParams.get('q') ?? '';

  const [city, setCity] = useState<string>(initialCity);
  const [cuisine, setCuisine] = useState<string>(initialCuisine);
  const [query, setQuery] = useState<string>(initialQuery);
  const [openOnly, setOpenOnly] = useState<boolean>(true);
  const [jainOnly, setJainOnly] = useState<boolean>(false);
  const [diet, setDiet] = useState<string>('');
  const [excludeAllergen, setExcludeAllergen] = useState<string>('');
  const [minRating, setMinRating] = useState<string>('');
  const [maxBudget, setMaxBudget] = useState<string>('');
  const [maxEta, setMaxEta] = useState<string>('');
  const [minSpice, setMinSpice] = useState<string>('');
  const [showMobileFilters, setShowMobileFilters] = useState<boolean>(false);

  const filterKey = `${city}|${cuisine}|${diet}|${excludeAllergen}|${minRating}|${query}|${openOnly}|${jainOnly}|${maxBudget}|${maxEta}|${minSpice}`;
  const [loadedKey, setLoadedKey] = useState<string>('');
  const [manualSearching, setManualSearching] = useState<boolean>(false);
  const [data, setData] = useState<SearchRestaurantsResponse | null>(null);
  const [cart, setCart] = useState<CartViewResponse | null>(null);
  const loading = manualSearching || loadedKey !== filterKey;
  const [error, setError] = useState<string | null>(null);
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [cartFeedback, setCartFeedback] = useState<string | null>(null);
  const [pendingReplaceDishId, setPendingReplaceDishId] = useState<string | null>(null);

  const refreshCart = useCallback(async () => {
    try {
      const res = await fetch('/api/cart');
      if (res.ok) {
        const json = await res.json();
        if (json.ok) setCart(json as CartViewResponse);
      }
    } catch {
      // Unauthenticated or transient error
    }
  }, []);

  const runSearch = useCallback(
    async (overrides?: { maxBudget?: string; maxEta?: string }) => {
      setManualSearching(true);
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
        setLoadedKey(filterKey);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to search restaurants.');
      } finally {
        setManualSearching(false);
      }
    },
    [
      city,
      cuisine,
      diet,
      excludeAllergen,
      minRating,
      query,
      openOnly,
      jainOnly,
      maxBudget,
      maxEta,
      minSpice,
      filterKey,
    ]
  );

  useEffect(() => {
    let active = true;
    const hasSupabaseCookie =
      typeof document !== 'undefined' && document.cookie.includes('sb-');
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((hJson) => {
        if (!active) return;
        if (!hJson?.local_preview && !hasSupabaseCookie) return;
        return fetch('/api/cart')
          .then((res) => (res.ok ? res.json() : null))
          .then((json) => {
            if (active && json?.ok) setCart(json as CartViewResponse);
          });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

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
          setLoadedKey(filterKey);
          return;
        }
        setError(null);
        setData(json as SearchRestaurantsResponse);
        setLoadedKey(filterKey);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to search restaurants.');
          setLoadedKey(filterKey);
        }
      });

    return () => {
      active = false;
    };
  }, [
    city,
    cuisine,
    diet,
    excludeAllergen,
    minRating,
    query,
    openOnly,
    jainOnly,
    maxBudget,
    maxEta,
    minSpice,
    filterKey,
  ]);

  async function handleSelectRescueDish(dishId: string, replaceCart = false) {
    setBusyDishId(dishId);
    setCartFeedback(null);
    try {
      const res = await fetch('/api/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add',
          dish_id: dishId,
          quantity: 1,
          replace_cart: replaceCart,
        }),
      });
      const json = await res.json();
      if (res.status === 401) {
        router.push('/login?next=/restaurants');
        return;
      }
      if (!res.ok || !json.ok) {
        if (json.error_code === 'CART_CHANGED') {
          setPendingReplaceDishId(dishId);
          return;
        }
        setCartFeedback(json.message ?? 'Unable to add dish to cart.');
        return;
      }
      setPendingReplaceDishId(null);
      setCartFeedback(`Added ${dishId} to your cart (Total ₹${json.totalRupees}).`);
      refreshCart();
    } finally {
      setBusyDishId(null);
    }
  }

  const totalCartItems =
    cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  return (
    <main className="mx-auto max-w-[1600px] px-4 py-6 pb-24 sm:px-6 lg:px-10">
      {/* Page Title & Ask Genie Entry */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#20251F] sm:text-3xl">
            Kitchen &amp; Safety Explorer
          </h1>
          <p className="mt-0.5 text-sm text-[#555952]">
            Filter 120 kitchens by city, diet, listed allergens, spice, budget, and delivery time.
          </p>
        </div>
        <Link
          href="/genie"
          className={buttonVariants({ variant: 'forest', size: 'md' })}
        >
          <Sparkles className="h-4 w-4 text-[#F3B64C]" aria-hidden="true" />
          Ask Genie Instead
        </Link>
      </div>

      {/* Swipeable Cuisine Category Rail */}
      <div
        className="no-scrollbar mb-4 flex gap-2 overflow-x-auto pb-1"
        role="tablist"
        aria-label="Filter by cuisine"
      >
        {CUISINES.map((c) => {
          const active = cuisine === c;
          return (
            <button
              key={c || 'all'}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCuisine(c)}
              className={`min-h-[38px] shrink-0 cursor-pointer rounded-full border px-4 text-xs font-bold transition ${
                active
                  ? 'border-[#214E3A] bg-[#214E3A] text-white shadow-xs'
                  : 'border-[#E5DFD5] bg-white text-[#20251F] hover:border-[#E85D2A] hover:text-[#B84014]'
              }`}
            >
              {c || 'All Cuisines'}
            </button>
          );
        })}
      </div>

      {/* Compact Top Search + Mobile Filters Toggle */}
      <Card className="mb-6 p-3.5 sm:p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch();
          }}
          className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
        >
          <div className="sm:w-44">
            <Select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              aria-label="Filter city"
            >
              <option value="">All / Profile City</option>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>

          <div className="relative flex-1" data-care-target="restaurants-search">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#555952]"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dish or kitchen (e.g. dosa, biryani, paneer)..."
              aria-label="Search dish or restaurant"
              className="pl-9"
            />
          </div>

          <div className="flex gap-2">
            <Button type="submit" className="flex-1 sm:flex-none">
              <Search className="h-4 w-4" aria-hidden="true" />
              Search
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowMobileFilters((v) => !v)}
              aria-expanded={showMobileFilters}
              className="sm:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              Filters
            </Button>
          </div>
        </form>

        {/* Detailed Filter Controls (always visible on sm+, collapsible on mobile) */}
        <div
          className={`${
            showMobileFilters ? 'mt-3 flex' : 'hidden sm:mt-3 sm:flex'
          } flex-wrap items-center gap-2.5 border-t border-[#EFEAE0] pt-3 text-xs`}
        >
          <Select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            aria-label="Filter cuisine"
            className="w-full sm:w-auto sm:min-w-[140px]"
          >
            <option value="">All Cuisines</option>
            {CUISINES.filter(Boolean).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>

          <Select
            value={diet}
            onChange={(e) => setDiet(e.target.value)}
            aria-label="Dietary filter"
            className="w-full sm:w-auto sm:min-w-[145px]"
          >
            <option value="">Profile Diet</option>
            {DIETARY_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {formatDietLabel(mode)}
              </option>
            ))}
          </Select>

          <Select
            value={excludeAllergen}
            onChange={(e) => setExcludeAllergen(e.target.value)}
            aria-label="Exclude allergen"
            className="w-full sm:w-auto sm:min-w-[160px]"
          >
            <option value="">+ Exclude Allergen</option>
            {FILTER_ALLERGENS.map((a) => (
              <option key={a} value={a}>
                No {formatAllergenLabel(a)}
              </option>
            ))}
          </Select>

          <Select
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            aria-label="Minimum rating"
            className="w-full sm:w-auto sm:min-w-[125px]"
          >
            <option value="">Any Rating</option>
            <option value="4.0">Rating 4.0+</option>
            <option value="4.3">Rating 4.3+</option>
            <option value="4.5">Rating 4.5+</option>
          </Select>

          <Input
            type="number"
            min={50}
            value={maxBudget}
            onChange={(e) => setMaxBudget(e.target.value)}
            placeholder="Max ₹ (300)"
            aria-label="Max budget rupees"
            className="w-full sm:w-36"
          />

          <Input
            type="number"
            min={5}
            value={maxEta}
            onChange={(e) => setMaxEta(e.target.value)}
            placeholder="Max ETA min"
            aria-label="Max ETA minutes"
            className="w-full sm:w-32"
          />

          <Select
            value={minSpice}
            onChange={(e) => setMinSpice(e.target.value)}
            aria-label="Minimum spice"
            className="w-full sm:w-auto sm:min-w-[125px]"
          >
            <option value="">Any Spice</option>
            <option value="0">Mild (0+)</option>
            <option value="2">Medium (2+)</option>
            <option value="3">Spicy (3+)</option>
            <option value="4">Hot (4+)</option>
          </Select>

          <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 font-semibold text-[#20251F]">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
              className="h-4 w-4 accent-[#E85D2A]"
            />
            Open kitchens only
          </label>

          <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 font-semibold text-[#20251F]">
            <input
              type="checkbox"
              checked={jainOnly}
              onChange={(e) => setJainOnly(e.target.checked)}
              className="h-4 w-4 accent-[#E85D2A]"
            />
            Jain-friendly only
          </label>
        </div>

        {data && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#555952]">
            <span className="font-mono font-semibold tabular-nums">
              City: {data.city} • {data.totalRestaurantsMatched} kitchen(s) matched
            </span>
            {(cuisine || query || diet || excludeAllergen || minRating || maxBudget || maxEta || minSpice || jainOnly) && (
              <button
                type="button"
                onClick={() => {
                  setCuisine('');
                  setQuery('');
                  setDiet('');
                  setExcludeAllergen('');
                  setMinRating('');
                  setMaxBudget('');
                  setMaxEta('');
                  setMinSpice('');
                  setJainOnly(false);
                }}
                className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#B84014] hover:underline"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Reset filters
              </button>
            )}
          </div>
        )}
      </Card>

      {cartFeedback && (
        <div
          role="status"
          className="mb-4 flex items-center justify-between rounded-2xl border border-[#214E3A]/20 bg-[#E9F5EE] px-4 py-2.5 text-xs font-semibold text-[#214E3A]"
        >
          <span>{cartFeedback}</span>
          <Link href="/cart" className="font-bold underline">
            Open Cart →
          </Link>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-2xl border border-[#FECDD3] bg-[#FFE4E6] px-4 py-3 text-xs font-medium text-[#9F1239]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((k) => (
            <SkeletonCard key={k} />
          ))}
        </div>
      ) : data && data.restaurants.length > 0 ? (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {data.restaurants.map((entry, idx) => {
            const sampleMatch = entry.sampleCompatibleDishes[0];
            const photo = resolveFoodPhoto({
              dishName: sampleMatch?.dish.name,
              cuisine: entry.restaurant.cuisine,
              vegType: sampleMatch?.dish.veg_type,
              seedIndex: idx,
            });
            const sampleEta = sampleMatch?.safetyPassport.eta.totalEtaMinutes;

            return (
              <ScrollReveal key={entry.restaurant.id} delayMs={Math.min((idx % 6) * 40, 200)}>
                <Card
                  className="group flex h-full flex-col justify-between overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:border-[#E85D2A]/45 hover:shadow-md"
                >
                <div>
                  {/* Representative Culinary Photography Banner */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EFEAE0]">
                    <Image
                      src={photo.src}
                      alt={photo.alt}
                      fill
                      sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 400px"
                      className="object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3">
                      <StatusPill tone={entry.restaurant.is_open ? 'pass' : 'fail'}>
                        {entry.restaurant.is_open ? 'Open Now' : 'Closed'}
                      </StatusPill>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#20251F]/85 px-2.5 py-1 font-mono text-xs font-bold text-white backdrop-blur-xs">
                        <Star className="h-3 w-3 fill-[#F3B64C] text-[#F3B64C]" aria-hidden="true" />
                        {entry.restaurant.rating.toFixed(1)}
                      </span>
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="font-display text-lg font-bold text-[#20251F]">
                          {entry.restaurant.name}
                        </h2>
                        <p className="text-xs font-medium text-[#555952]">
                          {entry.restaurant.cuisine} • {entry.restaurant.city} •{' '}
                          {'₹'.repeat(entry.restaurant.price_band)}
                          <span className="ml-1.5 font-mono text-[11px] text-[#555952]">
                            ({entry.restaurant.id})
                          </span>
                        </p>
                      </div>
                    </div>

                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#555952]">
                      {entry.restaurant.sanitized_summary}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#555952] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[#E85D2A]" aria-hidden="true" />
                        {sampleEta ? `~${sampleEta} min total` : `~${entry.estimatedTravelMinutes}m travel`} •{' '}
                        {entry.distanceKm} km
                      </span>
                      <span className="font-bold text-[#214E3A]">
                        {entry.compatibleDishCount} safe dish(es)
                      </span>
                    </div>

                    {sampleMatch && (
                      <div className="mt-3">
                        <p className="mb-1 text-[11px] font-semibold text-[#555952]">
                          Highlighted match: {sampleMatch.dish.name}
                        </p>
                        <SafetyPassportBadge passport={sampleMatch.safetyPassport} compact />
                      </div>
                    )}
                  </div>
                </div>

                <div className="border-t border-[#EFEAE0] px-4 py-3">
                  <Link
                    href={`/restaurants/${entry.restaurant.id}`}
                    className={buttonVariants({
                      variant: 'secondary',
                      size: 'sm',
                      className: 'w-full font-bold',
                    })}
                  >
                    <Store className="h-3.5 w-3.5 text-[#E85D2A]" aria-hidden="true" />
                    View Menu (25 Dishes)
                  </Link>
                </div>
              </Card>
            </ScrollReveal>
            );
          })}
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
        <Card className="p-8 text-center text-sm text-[#555952]">
          No kitchens matched your current filters. Try clearing one filter to explore more options.
        </Card>
      )}

      {/* Single-Kitchen Switch Confirmation Sheet */}
      <BottomSheet
        open={Boolean(pendingReplaceDishId)}
        onClose={() => setPendingReplaceDishId(null)}
        title="Start cart from this kitchen?"
        subtitle="Your cart already contains dishes from another kitchen."
      >
        <p className="text-sm text-[#555952]">
          Twiggy Genie locks each order to a single kitchen for accurate ETA and verified kitchen handling.
          Replace your current items with{' '}
          <span className="font-mono font-bold text-[#20251F]">
            {pendingReplaceDishId}
          </span>
          ?
        </p>
        <div className="mt-5 flex gap-2.5">
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => setPendingReplaceDishId(null)}
          >
            Keep Current Cart
          </Button>
          <Button
            variant="primary"
            className="flex-1"
            disabled={!pendingReplaceDishId || busyDishId === pendingReplaceDishId}
            onClick={() =>
              pendingReplaceDishId &&
              handleSelectRescueDish(pendingReplaceDishId, true)
            }
          >
            Replace Cart &amp; Add
          </Button>
        </div>
      </BottomSheet>

      <StickyCartBar
        itemCount={totalCartItems}
        totalRupees={cart?.totalRupees ?? 0}
        restaurantName={cart?.restaurant?.name}
        safetyOk={cart?.cartSafetyPassport.isCheckoutAllowed}
      />
    </main>
  );
}

export default function RestaurantsPage() {
  return (
    <div className="min-h-screen bg-[#FAF8F4]">
      <AppHeader />
      <Suspense
        fallback={
          <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((k) => (
              <SkeletonCard key={k} />
            ))}
          </div>
        }
      >
        <RestaurantsExplorerInner />
      </Suspense>
    </div>
  );
}
