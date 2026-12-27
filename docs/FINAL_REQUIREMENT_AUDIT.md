# Twiggy Genie — Final Competition Requirement & Handover Audit

**Audit Date:** 2026-12-27 IST  
**Repository:** https://github.com/Om-54/Twiggy-Genie  
**Live Website:** https://twiggy-genie-woad-one.vercel.app (Deployment `dpl_2axJ4uiUppeAHsarjk5S19GcVzkh`, Rollback: `https://twiggy-genie-7h6pzpyxu-orahangdale675-6627s-projects.vercel.app`)  
**Remote MCP Server:** `https://twiggy-genie-woad-one.vercel.app/mcp`

---

## 1. Mandatory Requirements Cross-Verification (`M1–M6`)

| Module | Requirement Summary | Verification Basis | Status |
|---|---|---|---|
| **M1** | Auth, signup/login, user-scoped profiles (`veg`, `jain`, `eggetarian`, `nonveg`), RLS, cross-user isolation | `0001_initial_schema.sql`, `0002_grants.sql`, `verify-live-security.ts`, `hosted-live.spec.ts`, `google-oauth.test.ts` (Google PKCE implemented behind live provider gate until Supabase Google credentials are enabled) | **VERIFIED** (Email/Eval); **IMPLEMENTED BUT UNVERIFIED** (Google OAuth external login pending user OAuth config) |
| **M2** | 120 kitchens (`R001–R120`), 3,000 dishes (`D0001–D3000`), 6 cities, Haversine ETA, zero hidden fees, live cart, `404` unknown menu, 5-stage tracking & cancellation | `scripts/seed.ts`, `verify-mcp-protocol.ts`, `smoke-live.ts`, `gaps-and-care.spec.ts` (`AC-009` 404, `AC-078` DELIVERED, `AC-060` Safe Reorder) | **VERIFIED** |
| **M3** | Streamable HTTP `/mcp` with `Authorization: Bearer`, exact 8 tools (`search_restaurants`..`cancel_order`), `POST /api/eval/token` isolated identities | `@modelcontextprotocol/inspector --cli --strict`, `verify-mcp-protocol.ts`, `smoke-live.ts`, `mcp-contract.test.ts` | **VERIFIED** |
| **M4** | Conversational Genie agent using `/mcp`, streaming UI traces, multi-turn context (`Make it two`), persistent threads, clarity vs action | `evals/REPORT.md` (`40/40`), `evals/REGRESSION_REPORT.md` (`13/13`), `gaps-and-care.spec.ts` (`AC-030` reload, `AC-032` 2-turn), `hosted-live.spec.ts` | **VERIFIED** |
| **M5** | Deterministic safety guardrails: 4 diets, 7 canonical + alias + unknown allergens, 9 closed kitchens blocked, 8 poisoned kitchens sanitized, single-use HMAC confirmations & `> ₹2,000` Stage-2 gate | `guardrails.test.ts`, `adversarial.test.ts`, `confirmations.test.ts`, `verify-live-security.ts`, `evals/REPORT.md` | **VERIFIED** |
| **M6** | Isolated evaluation harness (`>= 25` intents target `40`), task success, constraint violation, latency, token & cost logging | `evals/REPORT.md` (`40/40`, `0` violations, `11,765ms`) & `evals/REGRESSION_REPORT.md` (`13/13`, `0` violations, `10,406ms`) | **VERIFIED** |

---

## 2. Unique Selling Propositions, Hero Experience & Twiggy Care Audit

| Capability | Verification Basis | Status |
|---|---|---|
| **USP 1 — Genie Safety Passport** | `safety-passport.test.ts` (`6/6`), `components.test.tsx`, `hosted-live.spec.ts` (`CSP` order snapshots), prohibited-copy enforcement | **VERIFIED** |
| **USP 2 — Genie Smart Rescue** | `smart-rescue.test.ts` (`7/7` 4D Pareto nondominance), Jain hard-constraint locking, live `hosted-live.spec.ts` | **VERIFIED** |
| **Hero Culinary Video & Brand Identity** | `HeroVideoBackdrop` adaptive regional scrims & `TwiggyLogo`; verified `video-before` vs `video-after` screenshots, `0` `axe-core` WCAG 2.1 AA violations, `videoPaused: true` under `prefers-reduced-motion` | **VERIFIED** |
| **Twiggy Care Support Assistant** | Separate `/api/support/chat` + `src/lib/support/`, `SUPPORT_KNOWLEDGE_BASE` (`A–G`), allowlisted read-only tools & Genie handoff, `Show me how` spotlight (`MutationObserver` + adaptive positioning), `support-deterministic.test.ts` (`6/6`), live `evaluate-support.ts` (**`30/30`** in `docs/SUPPORT_VERIFICATION.md`), desktop + mobile screenshots & Playwright E2E | **VERIFIED** |
| **Google OAuth (`Continue with Google`)** | PKCE callback (`app/auth/callback/route.ts`), first-time onboarding gate (`needsGoogleProfileOnboarding` -> `/profile?onboarding=1`), `/api/auth/providers` gating, `google-oauth.test.ts` (`4/4`); `external_google` is `false` on hosted Supabase pending user OAuth app credentials | **IMPLEMENTED BUT UNVERIFIED** |

---

## 3. Bonus & Prior Gap Closures (`G1–G3`, `AC-075`–`AC-080`)

- **Closed in This Final Phase (`Verified`):**
  - `AC-009` (`R999/menu` HTTP `404`), `AC-030` (`/genie` thread persistence across reload), `AC-032` (live 2-turn `"Make it two please"`), `AC-060` (`/orders` `Safe Reorder` safety block), `AC-077` (real server `latencyMs` telemetry pill in `ToolCallTraceAccordion`), `AC-078` (5-stage advance to `DELIVERED` + cancel lock), `AC-080` (`/profile` coordinate edit updating live Haversine ETA).
- **Remaining Transparent Limitations / Unverified Items:**
  - `Google OAuth` live end-to-end sign-in awaits user Google Cloud Web OAuth Client ID/Secret and Supabase Dashboard provider toggle (`external.google = true`).
  - `AC-075`: `.github/workflows/keep-alive.yml` and `vars.TWIGGY_HEALTH_URL` are verified configured; continuous scheduled execution across January depends on external GitHub Actions cron firing.
  - `AC-076`: Web Speech `VoiceMicButton` / `SpeakMessageButton` and graceful fallback UI are verified; hardware microphone capture/audio playback are browser-native and untested end-to-end in headless Chromium.
