import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  ShieldCheck,
  Sparkles,
  Store,
  Zap,
} from 'lucide-react';
import { AppHeader } from '@/components/nav/AppHeader';
import { Button, Card, StatusPill } from '@/components/ui/primitives';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#FFFBF5] text-[#1C1917]">
      <AppHeader />

      {/* Demo sandbox notice */}
      <div className="border-b border-[#FED7AA] bg-[#FFF0E5] px-4 py-2 text-center text-xs font-medium text-[#9A3412]">
        Simulated Commerce Sandbox • 120 Restaurants & 3,000 Dishes across 6 Indian Cities • Orders are simulated (no real payment or delivery)
      </div>

      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
        {/* Hero */}
        <section className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="space-y-6 lg:col-span-7">
            <StatusPill tone="accent">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              India AI Open 2026 • Remote MCP Commerce
            </StatusPill>

            <h1 className="font-display text-4xl font-extrabold tracking-tight text-[#1C1917] sm:text-5xl">
              Food ordering AI with{' '}
              <span className="bg-gradient-to-r from-[#EA580C] to-[#FB7185] bg-clip-text text-transparent">
                deterministic receipts
              </span>
              , not guesses.
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-[#57534E] sm:text-lg">
              Twiggy Genie connects conversational Gemini intelligence directly to a
              per-user authenticated Streamable HTTP MCP server (<code className="font-mono text-sm text-[#9A3412]">/mcp</code>).
              Every dish is checked against dietary rules, 7 canonical allergens, Haversine ETA,
              closed-kitchen blocks, and cryptographic confirmation gates.
            </p>

            <div className="flex flex-wrap gap-3">
              <Link href="/genie">
                <Button size="lg">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Launch Genie Workspace
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
              <Link href="/restaurants">
                <Button variant="outline" size="lg">
                  <Store className="h-4 w-4" aria-hidden="true" />
                  Browse 120 Restaurants
                </Button>
              </Link>
            </div>

            <div className="pt-2">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#57534E]">
                Operating Cities
              </p>
              <div className="flex flex-wrap gap-2">
                {CITIES.map((city) => (
                  <Link
                    key={city}
                    href={`/restaurants?city=${encodeURIComponent(city)}`}
                    className="rounded-full border border-[#E7E0D6] bg-white px-3 py-1 text-xs font-medium text-[#1C1917] transition hover:border-[#EA580C] hover:text-[#EA580C]"
                  >
                    {city}
                  </Link>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive-style USP Preview */}
          <div className="space-y-4 lg:col-span-5">
            <Card className="border-[#E7E0D6] bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-[#F3EDE4] pb-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#EA580C]">
                    USP 1 • Genie Safety Passport
                  </p>
                  <h2 className="font-display text-lg font-bold">
                    Mysore Masala Dosa (Regular)
                  </h2>
                  <p className="font-mono text-xs text-[#57534E]">
                    D2114 • R085 Sweet Corner 85 • Bengaluru
                  </p>
                </div>
                <StatusPill tone="pass">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  PASS
                </StatusPill>
              </div>

              <div className="mt-3 space-y-2 text-xs">
                <div className="flex items-center justify-between rounded-xl bg-[#F7F3EC] px-3 py-2">
                  <span className="font-medium text-[#57534E]">Allergen Check</span>
                  <span className="font-semibold text-[#166534]">
                    No listed allergen match
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-[#F7F3EC] px-3 py-2">
                  <span className="font-medium text-[#57534E]">Diet & Availability</span>
                  <span className="font-semibold text-[#1C1917]">
                    Veg • Open • ₹272 ≤ ₹300
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-[#F7F3EC] px-3 py-2">
                  <span className="font-medium text-[#57534E]">Haversine ETA</span>
                  <span className="font-mono font-semibold text-[#1C1917]">
                    12m prep + 5m travel + 2m = 19 min
                  </span>
                </div>
              </div>

              <p className="mt-3 text-[11px] leading-relaxed text-[#57534E]">
                Based solely on listed menu allergen tags (7 tracked categories). Kitchen cross-contamination is not guaranteed.
              </p>
            </Card>

            <Card className="border-[#FED7AA] bg-[#FFF0E5]/50 p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#9A3412]">
                  USP 2 • Genie Smart Rescue
                </p>
                <StatusPill tone="accent">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Hard Constraints Locked
                </StatusPill>
              </div>
              <p className="mt-2 text-sm font-semibold text-[#1C1917]">
                Jain ≤ ₹200 in ≤ 15 min → 0 exact matches
              </p>
              <p className="mt-1 text-xs text-[#57534E]">
                Pareto nondominated frontier keeps Bengaluru + Open + Jain locked and surfaces exact trade-offs:
                <span className="font-mono font-semibold text-[#1C1917]">
                  {' '}D0158 ₹148 (+8m) • D2107 ₹272 (+4m) • D2115 ₹409 (+2m)
                </span>
              </p>
            </Card>
          </div>
        </section>

        {/* 3 Pillars */}
        <section className="mt-16 grid gap-6 md:grid-cols-3">
          <Card className="p-6">
            <ShieldCheck className="h-7 w-7 text-[#EA580C]" aria-hidden="true" />
            <h3 className="mt-3 font-display text-lg font-bold">
              Deterministic Guardrails
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
              Dietary rules, allergen aliases, closed-restaurant locks, prompt-injection sanitization,
              and PostgreSQL RLS run deterministically in backend code—independent of LLM outputs.
            </p>
          </Card>

          <Card className="p-6">
            <Zap className="h-7 w-7 text-[#EA580C]" aria-hidden="true" />
            <h3 className="mt-3 font-display text-lg font-bold">
              8-Tool Authenticated MCP
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
              Genie and external assistants (Cursor, MCP Inspector) share one stateless Streamable HTTP
              endpoint at <code className="font-mono text-xs">/mcp</code> with per-user bearer tokens.
            </p>
          </Card>

          <Card className="p-6">
            <Lock className="h-7 w-7 text-[#EA580C]" aria-hidden="true" />
            <h3 className="mt-3 font-display text-lg font-bold">
              Two-Stage Confirmation
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
              Single-use HMAC confirmation tokens bind cart hash, version, and profile preferences—and
              orders above ₹2,000 enforce an explicit second confirmation stage.
            </p>
          </Card>
        </section>
      </main>
    </div>
  );
}
