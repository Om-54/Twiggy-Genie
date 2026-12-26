# Twiggy Genie — System Architecture

## 1. Live Production Architecture

```mermaid
flowchart LR
  Browser["User Browser / Playwright"] -->|"HTTPS Cookie Session"| UI["Next.js 16 App Router (11 Screens, Vercel bom1)"]
  UI -->|"POST /api/chat (useChat)"| ChatAPI["/api/chat (AI SDK v7 + Gemini 3.5 Flash-Lite)"]
  ChatAPI -->|"Streamable HTTP + Bearer JWT"| MCPRoute["/mcp (Stateless mcp-handler v2)"]
  ExtMCP["External MCP Clients / MCP Inspector"] -->|"POST/GET/DELETE /mcp + Bearer JWT"| MCPRoute
  Eval["Eval Runner / Judges"] -->|"POST /api/eval/token"| EvalRoute["/api/eval/token (Isolated User + JWT)"]
  UI -->|"Cookie / Bearer / SSE"| RestAPI["/api/* REST & SSE Commerce Endpoints"]
  RestAPI --> Service["Shared Commerce Service Layer"]
  MCPRoute --> Service
  Service --> Passports["Safety Passport & Smart Rescue Engines"]
  Service --> Guardrails["Deterministic Guardrails & Sanitizer"]
  Service -->|"User-Scoped RLS / Service Role RPC"| DB["Supabase PostgreSQL (ap-south-1) + Atomic RPC"]
```

- **Live Deployment:** `https://twiggy-genie-woad-one.vercel.app` (Vercel `bom1` Mumbai Serverless Functions)
- **Database & Auth:** Supabase PostgreSQL (`ap-south-1` Mumbai) initialized with `supabase/migrations/0001_initial_schema.sql` and `supabase/migrations/0002_grants.sql`

## 2. Database Entity-Relationship Model

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "1:1 user_id"
  AUTH_USERS ||--|| CARTS : "1:1 user_id"
  AUTH_USERS ||--o{ ORDERS : "owns"
  AUTH_USERS ||--o{ CONVERSATIONS : "owns"
  RESTAURANTS ||--o{ DISHES : "has 25 dishes"
  CARTS ||--o{ CART_ITEMS : "contains"
  DISHES ||--o{ CART_ITEMS : "dish_id"
  CARTS ||--o{ ORDER_CONFIRMATIONS : "binds cartVersion & cartHash"
  ORDERS ||--o{ ORDER_ITEMS : "snapshots"
  ORDERS ||--o{ ORDER_STATUS_EVENTS : "lifecycle events"
  CONVERSATIONS ||--o{ MESSAGES : "persisted chat + tool traces"
```

## 3. Order Confirmation & `> ₹2,000` State Machine

```mermaid
sequenceDiagram
  autonumber
  participant U as User / MCP Client
  participant S as preview_order / place_order
  participant DB as PostgreSQL (RLS + RPC)

  U->>S: preview_order()
  S->>DB: Load cart, dishes, restaurant, profile
  S->>S: Compute CartSafetyPassport (cartHash, preferencesHash, passportSignature)
  S->>DB: Invalidate prior pending tokens & insert Stage-1 token_hash (10m TTL)
  S-->>U: confirmation_id + itemized preview + requires_second_confirm (total > 2000)

  alt total <= 2000
    U->>S: place_order(confirmation_id)
    S->>S: Verify HMAC + userId + expiry + live cartHash & preferencesHash
    S->>DB: place_order_atomic() -> lock cart, UPDATE status='consumed', insert PLACED order, clear cart
    S-->>U: Order ORD-... (PLACED)
  else total > 2000 (Two-Stage Gate)
    U->>S: place_order(stage1_confirmation_id)
    S->>DB: Consume Stage-1 token, mint Stage-2 token (stage=2, parent_id)
    S-->>U: SECOND_CONFIRMATION_REQUIRED + stage2_confirmation_id
    U->>S: place_order(stage2_confirmation_id, confirm_high_value=true)
    S->>DB: place_order_atomic(expected_stage=2) -> insert PLACED order, clear cart
    S-->>U: Order ORD-... (PLACED)
  end
```

## 4. Security & Guardrail Layers

1. **Authentication & RLS Isolation:** Every browser request validates via `supabase.auth.getUser()` (`@supabase/ssr`), and every `/mcp` + Bearer `/api/*` request validates via `supabase.auth.getUser(token)` creating a user-scoped client (`global.headers.Authorization`) so PostgreSQL Row-Level Security (`auth.uid()`) isolates every profile, cart, confirmation, order, and conversation. Explicit grants in `0002_grants.sql` restrict `authenticated` clients to `SELECT`-only on `carts`, `cart_items`, `order_confirmations`, `orders`, `order_items`, `order_status_events`, and `tool_audit_logs`, while `place_order_atomic` and `check_and_increment_rate_limit` are `service_role`-only (`SECURITY DEFINER` with pinned `search_path`).
2. **Untrusted Catalog Data Isolation:** Restaurant descriptions (including the 8 injected payloads `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are never parsed by deterministic safety/rescue logic and are sanitized via `sanitizeCatalogDescription()` before entering LLM context or UI cards.
3. **Deterministic Safety & Pricing:** Dietary rules (`veg`, `jain`, `eggetarian`, `nonveg`), canonical + alias allergens + conservative unknown blocking, `is_open === true`, same-city enforcement, Haversine ETA (`prep_minutes + ceil(km / 25 * 60) + 2`), non-culinary descriptor normalization in search (`Dinner`, `light lunch`, `Jain`), and backend-only pricing (`₹0` hidden fees) execute strictly in backend TypeScript and PostgreSQL.
4. **TOCTOU & Replay Defense:** Cart mutations and profile edits increment `cart_version` / change `preferencesHash` and invalidate pending confirmation tokens. `place_order_atomic()` consumes confirmation tokens in one row-locked transaction (`UPDATE ... WHERE status='pending' RETURNING *`).
5. **External MCP Security Boundary:** While `/api/chat` and `/checkout` enforce human consent in UI before dispatching `place_order`, an external MCP client acting autonomously must obtain human consent on the user side; the backend independently enforces bearer identity, budget constraints, `CART_CHANGED`, single-use HMAC expiry, and Stage-2 confirmation chaining.

## 5. Commerce Simulation & Bonus Flow

- **Order Simulation:** `GET /api/orders/[id]`, `POST /api/orders/[id]/advance`, and `GET /api/orders/[id]/stream` compute persistent timestamp-based stage progression (`PLACED` -> `ACCEPTED` -> `PREPARING` -> `OUT_FOR_DELIVERY` -> `DELIVERED`, or `CANCELLED` while `PLACED`/`ACCEPTED`) without relying on volatile in-memory timers.
- **Past-Order Preference Memory:** `src/lib/commerce/order-memory.ts` + `GET /api/orders/usual` summarize the user's real completed/placed order history and re-verify historical items through live `buildDishSafetyPassport()` so stale or newly restricted allergens are never re-ordered blindly.

## 6. Free-Tier Availability Through Jan 31

- **Supabase Free Tier:** `.github/workflows/keep-alive.yml` is configured with `vars.TWIGGY_HEALTH_URL=https://twiggy-genie-woad-one.vercel.app/api/health`, pinging Supabase via `/api/health` every 3 days alongside manual `workflow_dispatch` support.
- **Vercel Hobby (`bom1`):** Co-located with Supabase `ap-south-1` (Mumbai) in `vercel.json` to minimize cross-region round trips, using stateless Streamable HTTP `/mcp` (`runtime = 'nodejs'`, `maxDuration = 60`) and Deployment Protection disabled for public judge/MCP access.
- **Gemini Free Tier:** Uses `gemini-3.5-flash-lite` (fallback `gemini-3.1-flash-lite-preview`) paired with lean `compactMcpTextValue()` LLM tool outputs (~83% input token savings on broad searches) and automatic `429` exponential retry/fallback in `/api/chat`.


## 7. Post-Redesign UI, Accessibility & Teardown Latency Hardening

- **Brand & Media Layer:** Bespoke crest logo (`components/nav/TwiggyLogo.tsx` + `app/icon.svg`), deterministic cuisine-balanced dish photo resolver (`src/lib/commerce/food-images.ts` mapping 12 optimized WebP assets), interactive hero Safety Showcase (`components/landing/HeroSafetyShowcase.tsx`), and reduced-motion-aware `HeroVideoBackdrop` (`components/motion/MotionPrimitives.tsx`).
- **Accessible Palette & Fluid Responsive Shell:** Primary burnt-terracotta controls & brand wordmark upgraded to `#C44517` (`>= 5.0:1` WCAG 2.1 AA contrast on `#FFFFFF`/`#FAF8F4` and dark forest badges `#FDE8B0`), verified at `0` `axe-core` WCAG 2.0/2.1 A & AA violations across all 11 tested views (`docs/UX_AUDIT.md`), with `min-w-0` grids and `lg:` breakpoint nav preventing tablet/mobile horizontal overflow.
- **Persistent Cart Override & SSE Close Optimization:** `carts.active_budget_rupees` persists approved explicit budget increases across subsequent cart steppers/checkout (`src/lib/commerce/service.ts`) while clearing on empty cart or profile budget changes; `/api/chat` compacts stored `tool_trace` payloads (`compactToolOutputForPersistence`) and bounds post-finish `onEndPersist`/`client.close()` teardown (`500ms` race) to eliminate `>15s` post-finish SSE stalls.


## 8. Google OAuth PKCE Onboarding & Twiggy Care Read-Only Support Architecture

- **Google OAuth PKCE & First-Time Onboarding Boundary:** `/api/auth/providers` inspects live Supabase `/auth/v1/settings` (`external.google`) so `ContinueWithGoogleButton` activates seamlessly once Google Cloud OAuth credentials are configured without exposing dead login buttons prematurely. `app/auth/callback/route.ts` exchanges PKCE codes cleanly, surfaces OAuth cancellation/exchange errors safely, and evaluates `needsGoogleProfileOnboarding()` to route first-time Google sign-ins to `/profile?onboarding=1` without guessing diets or allergies. `POST /api/auth/logout` clears SSR & preview session cookies cleanly.
- **Twiggy Care AI Support (`src/lib/support/`, `POST /api/support/chat`, `components/support/`):** Isolated completely from Genie ordering (`/api/chat`) and the external 8-tool MCP endpoint (`/mcp`). Enforces strict read-only tool wrappers (`support-tools.ts`), allows public FAQs for anonymous guests while gating private order/cart/safety lookups, transfers ordering requests explicitly via `GenieHandoffCard` (`/genie?draft=...`), renders structured support cards (`SupportCards.tsx`), and executes allowlisted DOM guidance (`GuideSpotlightOverlay.tsx` + `MutationObserver`).
