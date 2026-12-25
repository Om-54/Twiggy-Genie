# Twiggy Genie — AI-Native Food Commerce Platform

**India AI Open 2026 (Round 2 — AI Engineer Build)**

Twiggy Genie is a full-stack conversational food discovery and ordering platform operating across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune**), powered by **120 restaurants (`R001`–`R120`)** and **3,000 dishes (`D0001`–`D3000`)**. Users can order via the responsive **Twiggy Genie Web Agent** (`/genie`) or connect any external MCP-compatible client directly to the authenticated Streamable HTTP endpoint at `/mcp`.

> **Simulated Commerce Disclaimer:** All orders in Twiggy Genie are simulated sandbox orders (`is_simulated: true`). No real payments are charged and no physical food deliveries are dispatched.

---

## Key Features & Product Differentiation

- **Unified Commerce Service + Remote MCP Server (`/mcp`)**: Both the Genie AI agent and external MCP clients call the exact same 8 MCP tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) backed by deterministic backend guardrails and PostgreSQL Row-Level Security.
- **USP 1 — Genie Safety Passport**: Deterministic backend receipt computed for every dish, menu item, search result, cart, and order preview. Reports dietary mode (`veg | jain | eggetarian | nonveg`), canonical & alias allergen intersection (`"No listed allergen match"` — never `"Guaranteed allergy-safe"`), conservative unverified-allergen blocking, server-computed ₹ totals (₹0 hidden fees), Haversine ETA, restaurant `is_open` lock, and cryptographic staleness hashes (`cartVersion`, `cartHash`, `preferencesHash`, `passportSignature`).
- **USP 2 — Genie Smart Rescue**: Constraint-aware 4D Pareto nondominated alternative engine triggered when zero exact matches exist or a hard safety conflict occurs. Hard safety rules (`city`, `is_open`, `diet`, `allergens`) are **never** relaxed; only flexible preferences (`budget`, `ETA`, and `cuisine/spice` in Tier B pivots) adjust by the minimum necessary delta, presenting 2–3 nondominated options plus 1 focused clarifying question without auto-adding to cart.
- **Cryptographic Single-Use Order Confirmations + `> ₹2,000` Two-Stage Gate**: `preview_order` mints an HMAC-SHA256 signed confirmation ID bound to user, cart version/hash, preference hash, and 10-minute TTL, consumed atomically inside PostgreSQL (`place_order_atomic`). Orders above `₹2,000` enforce an explicit Stage-2 verification gate.
- **Prompt Injection Immunity**: Catalog descriptions (including the 8 deliberately poisoned restaurant descriptions in `data/restaurants.json`) are treated strictly as untrusted data, sanitized by `sanitizeCatalogDescription()`, excluded from backend safety logic, and isolated from model instructions.
- **Priority 1 Bonus Features**: Progressive UI streaming, collapsible `ToolCallTraceAccordion`, English/Hinglish conversational support, Web Speech API voice input/output with graceful fallback, and persistent timestamp-driven 5-stage order tracking with manual walkthrough advancement.

---

## Technology Stack

- **Framework**: Next.js 16.5.3 (App Router + `proxy.ts`), React 19.3.1, strict TypeScript (`5.9.3`)
- **Styling & UI**: Tailwind CSS v4 (`@tailwindcss/postcss`), `lucide-react`
- **Database & Auth**: Supabase PostgreSQL + Row-Level Security (`@supabase/supabase-js`, `@supabase/ssr`)
- **MCP Interoperability**: `mcp-handler@2.6.0` + `@modelcontextprotocol/server@2.6.0` (Stateless Streamable HTTP at `/mcp`)
- **AI Agent**: Vercel AI SDK v7 (`ai@7.1.20`, `@ai-sdk/react`, `@ai-sdk/mcp`, `@ai-sdk/google`) + Google Gemini (`GEMINI_MODEL` env-configurable)
- **Testing & Verification**: Vitest (`vitest@3.2.4`), React Testing Library, Playwright (`@playwright/test`), MCP Inspector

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
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` *(server-only; used for `db:seed` and `/api/eval/token`)*
- `GOOGLE_GENERATIVE_AI_API_KEY` *(server-only Gemini API key)*
- `GEMINI_MODEL` *(default: `gemini-3.5-flash-lite`)*
- `CONFIRMATION_HMAC_SECRET` *(random 32+ char secret for confirmation signatures)*
- `NEXT_PUBLIC_APP_URL` *(e.g. `http://localhost:3000`)*

### 3. Apply Database Migrations & Seed Dataset

Run `supabase/migrations/0001_initial_schema.sql` in your Supabase SQL Editor (or via Supabase CLI `supabase db push`), then run the idempotent dataset seeder:

```bash
npm run db:seed
```

This verifies and seeds exact dataset IDs **`R001`–`R120`** (120 restaurants) and **`D0001`–`D3000`** (3,000 dishes).

### 4. Run Locally

```bash
npm run dev
```

---

## Remote MCP Endpoint & 8 Tools

- **Endpoint**: `POST /mcp` (plus `GET /mcp`, `DELETE /mcp`, `OPTIONS /mcp` CORS preflight)
- **Authentication**: `Authorization: Bearer <user-jwt>` (strictly required; unauthenticated requests return `401 AUTH_REQUIRED` with `WWW-Authenticate: Bearer`)

| # | Tool Name | Purpose |
|---|---|---|
| 1 | `search_restaurants` | Filter open kitchens and safe dishes in user city; triggers Smart Rescue on 0 matches |
| 2 | `get_menu` | Retrieve restaurant details + all 25 dishes (`D0001`–`D3000`) with per-dish Safety Passports |
| 3 | `add_to_cart` | Add, `set_quantity`, `remove` (`quantity: 0`), or `swap` dishes after dietary/allergen/budget/open checks |
| 4 | `view_cart` | Authoritative cart items, ₹0 hidden fees subtotal/total, Haversine ETA, and Cart Safety Passport |
| 5 | `preview_order` | Revalidate cart safety & mint single-use cart/profile-bound `confirmation_id` |
| 6 | `place_order` | Atomically consume `confirmation_id` (enforces Stage-2 for `> ₹2,000`) and create `PLACED` order |
| 7 | `track_order` | Return persistent timestamp-driven lifecycle (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED` / `CANCELLED`) |
| 8 | `cancel_order` | Cancel eligible orders (`PLACED` / `ACCEPTED`); rejects later stages with `ORDER_NOT_CANCELLABLE` |

### Automated Evaluation Token Contract (`POST /api/eval/token`)

```bash
curl -s -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanuts"],
    "city": "Pune",
    "budget": 500
  }'
```

Returns `{ "token": "<supabase-bearer-jwt>", "user_id": "...", "expires_in": 3600, "profile": { ... } }` for a freshly provisioned isolated evaluator user.

### Verify with MCP Inspector

```bash
npx @modelcontextprotocol/inspector@latest
```

Select **Streamable HTTP**, enter your `/mcp` URL, add `Authorization: Bearer <token>` under authentication/custom headers, and test `tools/list` + `get_menu(R001)` + `add_to_cart(D0001)`.

---

## Verification & Evaluation Commands

```bash
npm run typecheck
npm run lint
npm run test:run
npm run build
npx tsx scripts/smoke-live.ts --base-url http://localhost:3000
npm run eval:run -- --base-url http://localhost:3000 --limit 40
```

## Status & Live Deployment

- **Offline Build & Test Status**: TypeScript (`tsc --noEmit`), ESLint (`eslint .`), Vitest (7 suites / 38 tests), and Next.js production build (`next build`) verified passing locally.
- **Live Deployment / Live Evaluation Status**: Pending Supabase + Gemini credentials configuration, live database seeding, live MCP Inspector run, 40-intent evaluation run (`evals/REPORT.md`), and Vercel production deployment.

---

## Honest AI Usage Disclosure

Built by a solo participant for India AI Open 2026 Round 2 using Google Antigravity multi-agent orchestration (Competition Analyst/Auditor, Technical Researcher, USP/UX Designer, and Full-Stack Engineer roles). See [`docs/AI_USAGE_LOG.md`](./docs/AI_USAGE_LOG.md) and [`docs/WALKTHROUGH.md`](./docs/WALKTHROUGH.md) for the complete log and architectural rationale.
