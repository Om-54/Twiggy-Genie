'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Lock,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  Zap,
} from 'lucide-react';
import { TwiggyIntro } from '@/components/animation/TwiggyIntro';
import { HeroSafetyShowcase } from '@/components/landing/HeroSafetyShowcase';
import { HeroVideoBackdrop, ScrollReveal } from '@/components/motion/MotionPrimitives';
import { AppHeader } from '@/components/nav/AppHeader';
import { buttonVariants, Card, StatusPill } from '@/components/ui/primitives';
import { resolveFoodPhoto } from '@/lib/commerce/food-images';
import { CITIES, type CityName } from '@/lib/database/types';

const CUISINE_DISCOVERY = [
  { name: 'South Indian', caption: 'Crisp dosas & hot tiffins' },
  { name: 'Biryani', caption: 'Saffron handi specials' },
  { name: 'North Indian', caption: 'Paneer, curries & naan' },
  { name: 'Street Food', caption: 'Samosas, pav bhaji & chaat' },
  { name: 'Chinese', caption: 'Hakka bowls & manchurian' },
  { name: 'Healthy', caption: 'Quinoa & protein bowls' },
  { name: 'Desserts', caption: 'Gulab jamun & rasmalai' },
  { name: 'Seafood', caption: 'Coastal fish & prawn curries' },
] as const;

export default function LandingPage() {
  const router = useRouter();
  const [city, setCity] = useState<CityName>('Bengaluru');
  const [searchText, setSearchText] = useState('');

  function handleInstantDiscover(e: React.FormEvent) {
    e.preventDefault();
    const sp = new URLSearchParams();
    sp.set('city', city);
    if (searchText.trim()) {
      sp.set('q', searchText.trim());
    }
    router.push(`/restaurants?${sp.toString()}`);
  }

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#20251F]">
      <TwiggyIntro />
      <AppHeader />

      {/* Clear Simulated Commerce Disclosure */}
      <div className="border-b border-[#F3B64C]/40 bg-[#FFF5E2] px-4 py-1.5 text-center text-xs font-semibold text-[#20251F]">
        Simulated Food Ordering Sandbox • 120 Real Kitchens &amp; 3,000 Dishes across 6 Cities • No real payment or delivery
      </div>

      {/* Hero Wrapper with Adaptive Culinary Background Video */}
      <section className="relative overflow-hidden border-b border-[#E5DFD5]/80">
        <HeroVideoBackdrop />

        <main className="relative z-10 mx-auto max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center lg:gap-10">
            <div className="min-w-0 space-y-5 lg:col-span-7 animate-fade-in">
              <div className="rounded-3xl border border-white/80 bg-[#FAF8F4]/86 p-4 shadow-[0_8px_32px_rgba(32,37,31,0.07)] backdrop-blur-md sm:p-6">
                <StatusPill tone="pass">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Allergen &amp; Diet Checked on Every Dish
                </StatusPill>

                <h1 className="mt-4 break-words font-display text-3xl font-extrabold tracking-tight text-[#20251F] sm:text-5xl lg:leading-[1.08]">
                  Indian food ordered your way — with{' '}
                  <span className="text-[#C44517]">deterministic receipts</span>, not guesses.
                </h1>

                <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#20251F]/90 sm:text-lg">
                  Browse 120 kitchens across six cities or tell Genie what you crave in English
                  or Hinglish. Every dish verifies dietary rules, listed allergens, real
                  delivery ETA, and exact zero-fee totals before you confirm.
                </p>
              </div>

              {/* Instant City + Food Search Entry Pill */}
              <form
                onSubmit={handleInstantDiscover}
                data-care-target="landing-search"
                className="rounded-2xl border border-[#D8D0C3] bg-white/95 p-2 shadow-md backdrop-blur-xs transition-all duration-200 focus-within:border-[#C44517] focus-within:ring-2 focus-within:ring-[#C44517]/20"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-2 rounded-xl bg-[#FAF8F4] px-3 py-2 sm:w-44">
                    <MapPin className="h-4 w-4 shrink-0 text-[#C44517]" aria-hidden="true" />
                    <label htmlFor="hero-city" className="sr-only">
                      Select city
                    </label>
                    <select
                      id="hero-city"
                      value={city}
                      onChange={(e) => setCity(e.target.value as CityName)}
                      className="w-full cursor-pointer bg-transparent text-sm font-semibold text-[#20251F] focus:outline-none"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-1 items-center gap-2 px-2">
                    <Search className="h-4 w-4 shrink-0 text-[#555952]" aria-hidden="true" />
                    <label htmlFor="hero-query" className="sr-only">
                      Search dishes or cuisines
                    </label>
                    <input
                      id="hero-query"
                      type="text"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder="Search dosa, paneer biryani, pav bhaji..."
                      className="w-full bg-transparent py-2 text-sm text-[#20251F] placeholder:text-[#6B6F67] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    className={buttonVariants({
                      variant: 'primary',
                      size: 'md',
                      className: 'shrink-0 px-5',
                    })}
                  >
                    Find Food
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </form>

              {/* Primary Dual CTAs */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/genie"
                  className={buttonVariants({
                    variant: 'forest',
                    size: 'lg',
                    className: 'shadow-sm hover:shadow-md',
                  })}
                >
                  <Sparkles className="h-4 w-4 text-[#F3B64C]" aria-hidden="true" />
                  Order with Genie AI
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href={`/restaurants?city=${encodeURIComponent(city)}`}
                  className={buttonVariants({
                    variant: 'outline',
                    size: 'lg',
                    className: 'bg-white/95 backdrop-blur-xs',
                  })}
                >
                  <Store className="h-4 w-4 text-[#C44517]" aria-hidden="true" />
                  Explore {city} Kitchens
                </Link>
              </div>

              {/* Quick Operating Cities */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="rounded-full bg-[#FAF8F4]/90 px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-[#20251F]">
                  Cities:
                </span>
                {CITIES.map((c) => (
                  <Link
                    key={c}
                    href={`/restaurants?city=${encodeURIComponent(c)}`}
                    className={`inline-flex min-h-[34px] items-center rounded-full border px-3 text-xs font-semibold transition-all duration-150 hover:-translate-y-0.5 ${
                      city === c
                        ? 'border-[#20251F] bg-[#20251F] text-white shadow-xs'
                        : 'border-[#E5DFD5] bg-white/95 text-[#20251F] hover:border-[#C44517] hover:text-[#B84014]'
                    }`}
                  >
                    {c}
                  </Link>
                ))}
              </div>
            </div>

            {/* Right Column: Interactive Safety Passport & Smart Rescue Live Demo */}
            <div className="min-w-0 lg:col-span-5 animate-slide-up">
              <HeroSafetyShowcase />
            </div>
          </div>
        </main>
      </section>

      {/* Browse by Cuisine Photography Rail */}
      <div className="mx-auto max-w-[1600px] px-4 py-12 sm:px-6 lg:px-10">
        <ScrollReveal>
          <section aria-label="Browse by cuisine">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="font-display text-2xl font-extrabold text-[#20251F]">
                  What are you craving today?
                </h2>
                <p className="text-xs text-[#555952] sm:text-sm">
                  Representative culinary styles across all 120 verified kitchens.
                </p>
              </div>
              <Link
                href={`/restaurants?city=${encodeURIComponent(city)}`}
                className="text-xs font-bold text-[#B84014] hover:underline sm:text-sm"
              >
                See all menus →
              </Link>
            </div>

            <div className="no-scrollbar flex gap-4 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible md:grid-cols-4">
              {CUISINE_DISCOVERY.map((item, idx) => {
                const photo = resolveFoodPhoto({ cuisine: item.name, seedIndex: idx });
                return (
                  <ScrollReveal key={item.name} delayMs={Math.min(idx * 45, 240)}>
                    <Link
                      href={`/restaurants?city=${encodeURIComponent(city)}&cuisine=${encodeURIComponent(item.name)}`}
                      className="group block w-56 shrink-0 overflow-hidden rounded-2xl border border-[#E5DFD5] bg-white shadow-2xs transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:border-[#E85D2A]/50 hover:shadow-lg sm:w-auto"
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EFEAE0]">
                        <Image
                          src={photo.src}
                          alt={photo.alt}
                          fill
                          loading="eager"
                          sizes="(max-width: 640px) 224px, 280px"
                          className="object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-106"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#20251F]/25 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                      </div>
                      <div className="p-3.5">
                        <h3 className="font-display text-sm font-bold text-[#20251F] transition-colors group-hover:text-[#E85D2A]">
                          {item.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#555952]">{item.caption}</p>
                      </div>
                    </Link>
                  </ScrollReveal>
                );
              })}
            </div>
          </section>
        </ScrollReveal>

        {/* Three Clean Pillars */}
        <section className="mt-12 grid gap-4 md:grid-cols-3" aria-label="Platform pillars">
          <ScrollReveal delayMs={0}>
            <Card className="h-full p-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#214E3A]/35 hover:shadow-md">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#E9F5EE] text-[#214E3A]">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-3.5 font-display text-base font-bold text-[#20251F]">
                Strict Allergy &amp; Diet Guardrails
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#555952]">
                Vegetarian, Jain, Eggetarian, and 7 allergen filters are checked deterministically
                in the backend — never trusted solely to AI text generation.
              </p>
            </Card>
          </ScrollReveal>

          <ScrollReveal delayMs={80}>
            <Card className="h-full p-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#E85D2A]/35 hover:shadow-md">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF0E8] text-[#E85D2A]">
                <Zap className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-3.5 font-display text-base font-bold text-[#20251F]">
                Shared MCP Assistant Architecture
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#555952]">
                Genie and external AI clients share one authenticated remote{' '}
                <code className="rounded bg-[#F3EFE7] px-1.5 py-0.5 font-mono text-xs text-[#20251F]">
                  /mcp
                </code>{' '}
                tool server with identical pricing and safety checks.
              </p>
            </Card>
          </ScrollReveal>

          <ScrollReveal delayMs={160}>
            <Card className="h-full p-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#214E3A]/35 hover:shadow-md">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF5E2] text-[#B84014]">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-3.5 font-display text-base font-bold text-[#20251F]">
                Zero-Surprise Checkout Confirmation
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#555952]">
                Review exact zero-fee totals before confirming, with an extra protective
                confirmation step automatically triggered for orders over ₹2,000.
              </p>
            </Card>
          </ScrollReveal>
        </section>
      </div>
    </div>
  );
}
