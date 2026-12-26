# Twiggy Genie — AI-Native Food Commerce Platform

**India AI Open 2026 (Round 2 — AI Engineer Build)**

- **Live Production Website:** [https://twiggy-genie-woad-one.vercel.app](https://twiggy-genie-woad-one.vercel.app)
- **Remote Streamable HTTP MCP Endpoint:** `https://twiggy-genie-woad-one.vercel.app/mcp`
- **Public GitHub Repository:** [https://github.com/Om-54/Twiggy-Genie](https://github.com/Om-54/Twiggy-Genie)

Twiggy Genie is a full-stack conversational food discovery and ordering platform operating across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune**), powered by **120 restaurants (`R001`–`R120`, including 9 closed kitchens)** and **3,000 dishes (`D0001`–`D3000`)**. Users can order via the responsive **Twiggy Genie Web Agent** (`/genie`) or connect any external MCP-compatible client directly to the authenticated Streamable HTTP endpoint at `/mcp`.

> **Simulated Commerce Disclaimer:** All orders in Twiggy Genie are simulated sandbox orders (`is_simulated: true`). No real payments are charged and no physical food deliveries are dispatched.

---

## Key Features & Product Differentiation

- **Unified Commerce Service + Remote MCP Server (`/mcp`):** Both the Genie AI agent (`@ai-sdk/mcp`) and external MCP clients call the exact same 8 MCP tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) backed by deterministic backend guardrails and Supabase PostgreSQL Row-Level Security.
- **USP 1 — Genie Safety Passport:** Deterministic backend receipt computed for every dish, menu item, search result, cart, and order preview. Reports dietary mode (`veg | jain | eggetarian | nonveg`), canonical & alias allergen intersection (`"No listed allergen match"` — never `"Guaranteed allergy-safe"`), conservative unverified-allergen blocking, server-computed `₹` totals (`₹0` hidden fees), Haversine delivery ETA, restaurant `is_open` lock, and cryptographic staleness hashes (`cartVersion`, `cartHash`, `preferencesHash`, `passportSignature`).
- **USP 2 — Genie Smart Rescue:** Constraint-aware 4D Pareto nondominated alternative engine triggered when zero exact matches exist or a hard safety conflict occurs. Hard safety rules (`city`, `is_open`, `diet`, `allergens`) are **never** relaxed; only flexible preferences (`budget`, `ETA`, and `cuisine/spice` in Tier B pivots) adjust by the minimum necessary delta, presenting 2–3 nondominated options plus 1 focused clarifying question without auto-adding to cart.
- **Cryptographic Single-Use Order Confirmations + `> ₹2,000` Two-Stage Gate:** `preview_order` mints an HMAC-SHA256 signed `confirmation_id` bound to user, cart version/hash, preference hash, and 10-minute TTL, consumed atomically inside PostgreSQL (`place_order_atomic`). Orders above `₹2,000` enforce an independent Stage-2 verification gate (`428 SECOND_CONFIRMATION_REQUIRED` + `stage2_confirmation_id`).
- **Prompt Injection Immunity:** Catalog descriptions (including the 8 deliberately poisoned restaurant descriptions in `data/restaurants.json`) are treated strictly as untrusted data, sanitized by `sanitizeCatalogDescription()`, excluded from backend safety logic, and isolated from model instructions.
- **Verified Culinary Design, Animations & WCAG 2.1 AA Accessibility:** Bespoke SVG brand crest (`TwiggyLogo`), adaptive culinary hero video (`public/videos/hero-culinary.mp4` with regional contrast scrims honoring `prefers-reduced-motion`), 12 studio food WebP categories (`src/lib/commerce/food-images.ts`), tabular currency/time formatting, interactive Safety Showcase, 4.2s Undo Toast cart controls, BottomSheet kitchen-switch recovery, and **0 `axe-core` WCAG 2.1 AA violations** across bright hero frames and desktop/mobile views. See [`docs/UX_AUDIT.md`](./docs/UX_AUDIT.md).
- **Twiggy Care Support Assistant (`"A little help, whenever you need it."`):** Separate contextual AI customer support & website guidance assistant (`POST /api/support/chat`, `src/lib/support/`, `components/support/`) covering 7 FAQ categories (`A–G`), Hinglish & natural-language support, strictly read-only account cards (Order Status, Budget, Account, Food Safety, Smart Rescue), safe Genie draft handoffs (zero mutations or MCP expansion), and allowlisted **`Show me how`** guided spotlights (`30/30` verified in [`docs/SUPPORT_VERIFICATION.md`](./docs/SUPPORT_VERIFICATION.md)).
- **Google OAuth PKCE Onboarding (Feature-Gated Pending External Credentials):** Complete PKCE flow (`app/auth/callback/route.ts`, `src/lib/auth/oauth.ts`, `/api/auth/providers`, `ContinueWithGoogleButton.tsx`) routing first-time Google accounts to `/profile?onboarding=1` without guessing allergies; stays cleanly hidden in production until Google Cloud OAuth credentials are linked in Supabase Dashboard (`external.google = true`).

---

## Technology Stack

- **Framework:** Next.js 16.5.3 (App Router + `proxy.ts`), React 19.3.1, strict TypeScript (`5.9.3`)
- **Styling & UI:** Tailwind CSS v4 (`@tailwindcss/postcss`), `lucide-react`
- **Database & Auth:** Supabase PostgreSQL + Row-Level Security (`@supabase/supabase-js`, `@supabase/ssr`)
- **MCP Interoperability:** `mcp-handler@2.6.0` + `@modelcontextprotocol/server@2.6.0` (Stateless Streamable HTTP at `/mcp`)
- **AI Agent:** Vercel AI SDK v7 (`ai@7.1.20`, `@ai-sdk/react`, `@ai-sdk/mcp`, `@ai-sdk/google`) + Google Gemini (`GEMINI_MODEL=gemini-3.5-flash-lite`, fallback `GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite-preview`)
- **Testing & Verification:** Vitest (`vitest@3.2.4`), React Testing Library, Playwright (`@playwright/test`), `@modelcontextprotocol/sdk`, `@modelcontextprotocol/inspector`
- **Hosting:** Vercel (`bom1` Mumbai Serverless Functions) + Supabase (`ap-south-1` Mumbai) + GitHub Actions `keep-alive.yml`

---

## Demo & Interactive Access

- **Live Website:** Visit [https://twiggy-genie-woad-one.vercel.app](https://twiggy-genie-woad-one.vercel.app)
- **Quick Sign Up:** Click **Get Started** (`/signup`), choose your **City**, **Diet**, **Allergens**, and **Default Budget** — email verification is bypassed for hackathon evaluation so interactive browser sessions sign into `/genie` immediately.
- **Public Catalog Explorer:** Browse all 120 kitchens and 3,000 dishes without signing in at `/restaurants` and `/restaurants/R001`.
- **Isolated Local Preview Mode (No Cloud Keys Needed):** See [`LOCAL_SETUP.md`](./LOCAL_SETUP.md) to run locally via `npm run setup:local && npm run dev:local`.

---

## Local Setup & Database Seeding

### 1. Install Dependencies

```bash
cd twiggy-genie
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials (never commit `.env.local`):

```bash
cp .env.example .env.local
```

Required variables:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` *(publishable / anon key)*
- `SUPABASE_SERVICE_ROLE_KEY` *(server-only secret; used for `db:seed` and `/api/eval/token`)*
- `GOOGLE_GENERATIVE_AI_API_KEY` *(server-only Gemini API key)*
- `GEMINI_MODEL` *(verified: `gemini-3.5-flash-lite`)*
- `GEMINI_FALLBACK_MODEL` *(verified: `gemini-3.1-flash-lite-preview`)*
- `CONFIRMATION_HMAC_SECRET` *(random 32+ char secret for confirmation signatures)*
- `NEXT_PUBLIC_APP_URL` *(e.g. `https://twiggy-genie-woad-one.vercel.app` in production, `http://localhost:3000` locally)*

### 3. Apply Database Migrations & Seed Dataset

Run [`supabase/migrations/0001_initial_schema.sql`](./supabase/migrations/0001_initial_schema.sql) and [`supabase/migrations/0002_grants.sql`](./supabase/migrations/0002_grants.sql) in your Supabase SQL Editor, then run the idempotent dataset seeder:

```bash
npm run db:seed
```

This verifies and seeds exact dataset IDs **`R001`–`R120`** (120 restaurants, 9 closed) and **`D0001`–`D3000`** (3,000 dishes).

### 4. Run Locally

```bash
npm run dev
```

---

## Remote MCP Endpoint & 8 Tools

- **Endpoint:** `https://twiggy-genie-woad-one.vercel.app/mcp` (`POST /mcp`, `GET /mcp`, `DELETE /mcp`, `OPTIONS /mcp` CORS preflight)
- **Authentication:** `Authorization: Bearer <user-jwt>` (strictly required; unauthenticated requests return `401 AUTH_REQUIRED` with `WWW-Authenticate: Bearer`)

| # | Tool Name | Purpose & Key Parameters |
|---|---|---|
| 1 | `search_restaurants` | Filter open kitchens and safe dishes in user city (`city`, `cuisine`, `query`, `max_budget`, `max_eta_minutes`, `min_spice`, `max_spice`, `min_rating`, `jain_only`, `diet`, `exclude_allergens`, `limit`); triggers Smart Rescue on 0 matches |
| 2 | `get_menu` | Retrieve restaurant details + all 25 dishes (`restaurant_id`, `compatible_only`, `query`, `max_spice`, `max_budget`) preserving exact IDs `D0001`–`D3000` |
| 3 | `add_to_cart` | `action` (`add` \| `set_quantity` \| `remove` \| `swap`), `dish_id`, `quantity`, `swap_from_dish_id`, `replace_cart`, `max_budget`, `approve_budget_override` |
| 4 | `view_cart` | Authoritative cart items, `₹0` hidden fees subtotal/total, Haversine ETA, and `CartSafetyPassport` |
| 5 | `preview_order` | Revalidates cart safety & mints single-use cart/profile-bound `confirmation_id` (`delivery_address`, `max_budget`, `approve_budget_override`) |
| 6 | `place_order` | Atomically consumes `confirmation_id` (`confirmation_id`, `second_confirmation_id`, `confirm_high_value`) via PostgreSQL RPC and creates `PLACED` order |
| 7 | `track_order` | Returns persistent timestamp-driven lifecycle (`order_id`: `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED` / `CANCELLED`) |
| 8 | `cancel_order` | Cancels eligible orders (`order_id`, `reason`) in `PLACED` / `ACCEPTED` stage; rejects later stages with `ORDER_NOT_CANCELLABLE` |

### Automated Evaluation Token Contract (`POST /api/eval/token`)

```bash
curl -s -X POST https://twiggy-genie-woad-one.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanuts"],
    "city": "Pune",
    "budget": 500
  }'
```

Returns `{ "token": "<supabase-bearer-jwt>", "user_id": "...", "expires_in": 3600, "profile": { ... } }` for a freshly provisioned isolated evaluator user.

### Verify with MCP Inspector (`--cli` or Web UI)

```bash
TOKEN=$(curl -s -X POST https://twiggy-genie-woad-one.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":600}' | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'));console.log(d.token)")

npx @modelcontextprotocol/inspector --cli https://twiggy-genie-woad-one.vercel.app/mcp \
  --transport http \
  --header "Authorization: Bearer $TOKEN" \
  --method tools/list --strict

npx @modelcontextprotocol/inspector --cli https://twiggy-genie-woad-one.vercel.app/mcp \
  --transport http \
  --header "Authorization: Bearer $TOKEN" \
  --method tools/call --tool-name get_menu --tool-arg restaurant_id=R001
```

Or launch interactive Web UI via `npx @modelcontextprotocol/inspector@latest`, choose **Streamable HTTP**, set URL `https://twiggy-genie-woad-one.vercel.app/mcp`, and pass `Authorization: Bearer <token>`. Full redacted verification output is in [`docs/MCP_VERIFICATION.md`](./docs/MCP_VERIFICATION.md).

---

## Verification & Evaluation Results

All suites passed against the verified codebase and live hosted deployment:

- **Static & Unit / Acceptance Suites:** `typecheck` (`0` errors), `eslint` (`0` errors, `0` warnings), **Vitest `62/62` passed** across 12 test files (`google-oauth.test.ts` + `support-deterministic.test.ts` included), Next.js production build (**39 routes** compiled cleanly).
- **Twiggy Care Support Evaluation ([`docs/SUPPORT_VERIFICATION.md`](./docs/SUPPORT_VERIFICATION.md)):** **`30/30` (`100%`)** live support checks passed across categories A–G, Hinglish lookups, logged-out privacy enforcement, prompt injection defense, transactional Genie handoffs (`0` mutations, `0` cross-user privacy leaks).
- **Accessibility & Performance (`http://localhost:3000`):** Chromium `axe-core` scan confirmed **0 WCAG 2.0/2.1 A & AA violations across bright hero video frames, open desktop/mobile Twiggy Care drawers, and all app views**, `0px` horizontal overflow (`360px`–`1920px`), verified `prefers-reduced-motion` pause, CLS `0`–`0.0652`, LCP `32ms`–`1,236ms`, and `/api/chat` stream teardown `543 ms`.
- **Full Playwright Browser & Gap-Closure Suites:** `smoke.spec.ts` + `hosted-live.spec.ts` + `gaps-and-care.spec.ts` (**14 passed, 2 skipped** mobile duplicates), verifying `AC-009` 404, `AC-030` reload persistence, `AC-032` 2-turn Genie `"make it two"`, `AC-060` Safe Reorder block, `AC-077` trace latency pills, `AC-078` 5-stage `DELIVERED`, `AC-080` custom coordinate ETA deltas, and `Show me how` spotlight guidance.
- **Production Deployment Live Checks (`https://twiggy-genie-woad-one.vercel.app`):**
  - `smoke-live.ts` (`ALL LIVE VERIFICATION CHECKS PASSED!`), `verify-mcp-protocol.ts` via official `@modelcontextprotocol/sdk`, `@modelcontextprotocol/inspector --cli --strict` (`exit: 0`, exact 8 tools, `R001` 25 dishes / `D0001`, `add_to_cart(D0001)` `₹343`), `verify-live-security.ts` (direct PostgREST RLS blocking, guardrails, `409 CART_CHANGED`, `> ₹2,000` concurrency safety).
- **End-to-End 40-Intent Competition Evaluations ([`evals/REPORT.md`](./evals/REPORT.md), [`evals/FAILURE_JOURNAL.md`](./evals/FAILURE_JOURNAL.md)) & Post-Optimization Regression ([`evals/REGRESSION_REPORT.md`](./evals/REGRESSION_REPORT.md)):**
  - Full Baseline (`40/40`): **`40/40` (`100%`) task success rate**, **`0` diet/allergen/budget violations**, **`100%` confirmation compliance**, `1.1` avg tool calls, `11,765 ms` avg latency, `565,291` input / `9,596` output tokens (`~$0.0604` paid reference / `$0` Free Tier), plus verified multi-turn **`> ₹2,000` Stage-2 order (`ORD-2F8488AE`, `₹2,058`)**.
  - Post-Optimization 13-Intent Regression (`Intents #1`–`#13`, covering all dataset archetypes): **`13/13` (`100%`)**, **`0` violations**, **`100%` confirmation compliance**, `1.08` avg tools, **`10,406 ms` avg latency** (-11.5% end-to-end vs baseline), and verified Stage-2 **`ORD-0B3BAF89` (`₹2,058`)**.

---

## Known Limitations

- Orders and 5-stage deliveries (`PLACED` -> `DELIVERED`) are simulated sandbox operations; no real kitchen dispatch or payment gateway occurs.
- Allergen verification strictly checks menu tags in the 7 tracked categories (plus conservative blocking for unmapped tags) and cannot guarantee absence of kitchen cross-contamination.
- Haversine ETA assumes a fixed 25 km/h urban speed + 2-minute dispatch buffer with city-centroid coordinates when user coordinates are unset.
- Hosted on Vercel Hobby + Supabase Free Tier (`bom1` + `ap-south-1`); `.github/workflows/keep-alive.yml` pings `TWIGGY_HEALTH_URL` every 3 days to prevent 7-day Supabase free-tier auto-pausing through January 31, and long-lived SSE order streams are subject to standard serverless function timeouts (clients fall back gracefully to snapshot polling).

---

## Honest AI Usage Disclosure

Built by a solo participant for India AI Open 2026 Round 2 using Google Antigravity multi-agent orchestration (Competition Analyst/Auditor, Technical Researcher, USP/UX Designer, and Full-Stack Engineer roles). See [`docs/AI_USAGE_LOG.md`](./docs/AI_USAGE_LOG.md) and [`docs/WALKTHROUGH.md`](./docs/WALKTHROUGH.md) for the complete log, recorded pilot failures/fixes, and architectural rationale.
