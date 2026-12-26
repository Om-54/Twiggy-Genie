# Twiggy Genie — Local Preview & Development Setup Guide (macOS)

Run the full Twiggy Genie web application, REST commerce backend, real `/mcp` server (all 8 tools), Safety Passport, Smart Rescue, and deterministic Local Demo Genie assistant locally without requiring hosted Supabase, Gemini API, or Vercel credentials.

---

## 1. Prerequisites

- **macOS** (Apple Silicon or Intel)
- **Node.js `>= 22.0.0`** (verified on `v23.10.0`)
- **npm `>= 10.x`** (verified on `10.9.2`)

Check installed versions:

```bash
node -v
npm -v
```

---

## 2. Quick Start Commands

```bash
cd twiggy-genie
npm install
npm run setup:local
npm run dev:local
```

Wait ~2–4 seconds until Next.js reports `Ready`. Then open:

**`http://localhost:3000`** *(if port 3000 is already occupied, `dev:local` automatically picks the next free port in `3000–3009` and prints the exact URL).*

---

## 3. Demo Account & Separate User Testing

Open **`http://localhost:3000/login`** and click:

> **"Try Demo as Omprakash (Pune)"**

Pre-configured demo profile:

- **Name:** Omprakash
- **Email:** `omprakash@twiggy-local.test` (local password: `twiggy-local-demo`)
- **City:** `Pune`
- **Diet:** `veg` (Vegetarian)
- **Allergens:** `peanut`
- **Default Budget:** `₹500`

You can also open **`http://localhost:3000/signup`** to create independent local users with custom cities, diets, allergens, and budgets to test multi-user cart & order isolation.

---

## 4. Available Website Routes

| Screen | URL | Auth Required |
|---|---|---|
| Landing Page | `http://localhost:3000/` | No |
| Login & Demo Access | `http://localhost:3000/login` | No |
| Sign Up | `http://localhost:3000/signup` | No |
| Restaurant Explorer (120 Kitchens) | `http://localhost:3000/restaurants` | Optional |
| Restaurant Menu (25 Dishes each) | `http://localhost:3000/restaurants/R001` | Optional |
| Genie AI Workspace (MCP + USPs) | `http://localhost:3000/genie` | Yes |
| User Safety Profile | `http://localhost:3000/profile` | Yes |
| Live Cart & Safety Passport | `http://localhost:3000/cart` | Yes |
| Order Checkout & Stage-2 Confirmation | `http://localhost:3000/checkout` | Yes |
| Order History | `http://localhost:3000/orders` | Yes |
| Live Simulated Order Tracking | `http://localhost:3000/orders/<order-id>` | Yes |

**MCP & Health Endpoints:**
- Remote/Local Streamable HTTP MCP Endpoint: `http://localhost:3000/mcp` (Bearer token required)
- Isolated Eval Token Provisioner: `POST http://localhost:3000/api/eval/token`
- Health Check: `GET http://localhost:3000/api/health`

---

## 5. How Local Database Storage Works (`TWIGGY_LOCAL_PREVIEW=true`)

- `npm run dev:local` sets `TWIGGY_LOCAL_PREVIEW=true` ONLY for the local Next.js development process (`NODE_ENV === 'development'`).
- The original dataset files (`data/restaurants.json` — 120 restaurants, `data/dishes.json` — 3,000 dishes, `data/intents.json` — 40 intents) are loaded verbatim as read-only catalog sources.
- User sessions, profiles, carts, order confirmations, simulated orders, conversations, tool traces, and rate-limit buckets persist locally in `.local-preview/store.json` (gitignored).
- All 11 protected commerce & RLS rules, single-use confirmation checks, Stage-2 (`> ₹2,000`) enforcement, and `/mcp` Bearer authentication remain active against the local store.
- **Fail-Closed Safety:** Local Preview Mode automatically disables itself in production builds (`NODE_ENV === 'production'`), on Vercel (`VERCEL=1`), or whenever hosted Supabase env vars are configured.

---

## 6. Verification, Stopping, Restarting & Resetting

**Run local MCP + security + Playwright E2E checks** (with server running):

```bash
npm run test:local
```

**Run core static & unit/adversarial suites:**

```bash
npm run typecheck
npm run lint
npm run test:run
npm run build
```

**Stop the local server cleanly:**

- Press `Ctrl + C` in the terminal running `npm run dev:local`, **or** run:

```bash
npm run stop:local
```

**Reset only local demo carts, orders, and chat history** (never deletes `.env.local` or dataset files):

```bash
npm run reset:local
```

---

## 7. Switching From Local Preview Mode to Hosted Supabase & Gemini

1. Configure your real keys in `.env.local` (using `.env.example` as template):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GOOGLE_GENERATIVE_AI_API_KEY`
   - `CONFIRMATION_HMAC_SECRET`
2. Apply `supabase/migrations/0001_initial_schema.sql` and `supabase/migrations/0002_grants.sql` in your Supabase SQL Editor.
3. Run `npm run db:seed` to populate PostgreSQL with the exact 120 restaurants and 3,000 dishes.
4. Start normally with `npm run dev` (without `TWIGGY_LOCAL_PREVIEW=true`). As soon as `NEXT_PUBLIC_SUPABASE_URL` and `GOOGLE_GENERATIVE_AI_API_KEY` are present, Twiggy Genie uses real Supabase PostgreSQL, Supabase Auth, and live Gemini function calling over `/mcp`.
