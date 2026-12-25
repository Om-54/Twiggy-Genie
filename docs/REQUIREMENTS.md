# Twiggy Genie — Competition Requirements & Acceptance Criteria

**Author:** Agent 1 (Competition Analyst, Quality Controller & Independent Auditor)  
**Date:** 2026-12-25  
**Scope:** Full decomposition of India AI Open 2026 Round 2 mandatory (`P0`) and bonus (`P1`) requirements into atomic, testable Acceptance Criteria (`AC-001`–`AC-080`), grounded in observed dataset facts ([`DATASET_ANALYSIS.md`](./DATASET_ANALYSIS.md)) and Phase 0 USP/UX design contracts ([`PRODUCT_INNOVATION.md`](./PRODUCT_INNOVATION.md), [`UX_DESIGN.md`](./UX_DESIGN.md)).

---

## Pinned External Wire Contracts (Phase 0 Gate — Complete)

All competition wire contracts are pinned in [`DECISIONS.md`](./DECISIONS.md) (`DEC-003`–`DEC-008`):

1. **Exact 8 MCP Tools (`AC-020`):** `search_restaurants`, `get_menu`, `add_to_cart` (supports `action: 'add' | 'set_quantity' | 'remove' | 'swap'`, `quantity: 0` removal, `swap_from_dish_id`, `replace_cart`), `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`.
2. **`POST /api/eval/token` Wire Contract (`AC-016`, `AC-017`):** Accepts `{ diet, allergens, city, budget?, name?, delivery_lat?, delivery_lng?, delivery_address? }`, creates a fresh isolated confirmed Supabase user + profile, returns `{ token, user_id, expires_in, profile }`, and enforces non-blocking rate-limiting + strict Zod validation without requiring an undocumented judge secret.
3. **Zero Hidden Fees (`AC-010`, `AC-013`):** `delivery_fee = 0`, `totalRupees = sum(dish.price * quantity)`.
4. **Order Lifecycle & Error Codes (`AC-015`, `AC-021`, `AC-027`):** `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED` (and `CANCELLED` from `PLACED`/`ACCEPTED`); canonical error codes `AUTH_REQUIRED`, `INVALID_INPUT`, `DIET_VIOLATION`, `ALLERGEN_VIOLATION`, `BUDGET_EXCEEDED`, `RESTAURANT_CLOSED`, `INVALID_CONFIRMATION`, `CONFIRMATION_EXPIRED`, `CART_CHANGED` (includes passport staleness details), `ORDER_NOT_FOUND`, `ORDER_NOT_CANCELLABLE`.

---

## 1. M1 — Authentication & User Constraint Profiles (`AC-001`–`AC-006`)

- **`AC-001` [P0] Email/Password Auth & Route Protection:**  
  Given an unauthenticated client, requesting `/api/profile`, `/api/cart*`, `/api/orders*`, `/api/chat*`, or `/mcp` MUST return HTTP `401` (or redirect browser routes `/profile`, `/genie`, `/cart`, `/checkout`, `/orders*` to `/auth/login`). Given valid credentials on `/auth/signup` or `/auth/login`, Supabase Auth MUST establish an authenticated session and support sign-out.
- **`AC-002` [P0] User Constraint Profile CRUD:**  
  Authenticated users MUST be able to read and update (`GET`/`PUT /api/profile` and `/profile` UI) `city` (`Bengaluru | Chennai | Delhi | Hyderabad | Mumbai | Pune`), `diet` (`veg | jain | eggetarian | nonveg`), `allergens` (`string[]`), `maxBudgetRupees` (`number | null`), `maxEtaMinutes` (`number | null`), `spicePreference` (`{ min, max }` within `0..5`), and optional `deliveryLat` / `deliveryLng`.
- **`AC-003` [P0] Onboarding City & Diet Capture at Signup:**  
  `/auth/signup` MUST provide an optional onboarding step for `Home City` and `Diet` so newly created accounts immediately hold a valid `UserConstraintProfile` upon entering `/genie`.
- **`AC-004` [P0] Multi-Tenant RLS Isolation:**  
  With Supabase Row-Level Security enabled on `profiles`, `conversations`, `messages`, `carts`, `cart_items`, and `orders`, User A attempting to read, update, or delete any record owned by User B (via REST API, SQL client with user JWT, or `/mcp`) MUST receive `403`/`404`/0 affected rows.
- **`AC-005` [P0] Profile Change Invalidates Open Cart Passports:**  
  Whenever a user updates `city`, `diet`, `allergens`, `maxBudgetRupees`, `maxEtaMinutes`, `deliveryLat`, or `deliveryLng`, `preferencesHash` MUST change deterministically, causing any stale `CartSafetyPassport` (`isStale: true`) and previously minted `confirmToken` to fail verification until refreshed.
- **`AC-006` [P0] Allergen Alias Normalization & Unknown Preservation:**  
  Raw allergen strings MUST normalize deterministically (`"peanuts"` -> `"peanut"`, `"cashews"` -> `"tree_nut"`, `"lactose"` -> `"dairy"`, etc.) into the 7 canonical tags (`peanut`, `tree_nut`, `dairy`, `gluten`, `soy`, `egg`, `shellfish`), while unrecognized strings (e.g., `"sesame"`) MUST be retained in `unmappedUserAllergens` so safety checks conservatively flag them.

---

## 2. M2 — Seeded Catalog & Commerce API (`AC-007`–`AC-015`)

- **`AC-007` [P0] Idempotent Dataset Seeding with Exact IDs & Constraints:**  
  Seed script MUST idempotently load all **120** restaurants (`R001`–`R120`: 20 per city, 111 `is_open: true`, 9 `is_open: false`) and **3,000** dishes (`D0001`–`D3000`: 25 per restaurant, 0 orphan foreign keys). DB constraints MUST accept `price_band` in `1..4` (actual data `1..3`), `spice_level` in `0..5` (actual data includes `430` dishes at `0`), and MUST NOT put `UNIQUE(restaurant_id, name)` on `dishes` (since duplicate names like `D0076` and `D0079` `Paneer Biryani` exist inside `R004`).
- **`AC-008` [P0] Deterministic Restaurant Search (`GET /api/restaurants`):**  
  Filters restaurants and matching dishes by `city` (defaulting to user profile city), `cuisine`, `is_open`, `price_band`, `maxBudget`, `maxEta`, `diet`, `allergens`, `spice`, and text search; returns Haversine distance/ETA and count of profile-compatible dishes per restaurant.
- **`AC-009` [P0] Restaurant Menu Retrieval (`GET /api/restaurants/:id/menu`):**  
  Returns restaurant details (`id`, `name`, `city`, `cuisine`, `is_open`, `open_hours`, sanitized description) plus all **25** dishes with exact `dish_id`s (`D0001`–`D3000`) and live per-dish `SafetyPassport`; returns `404` for non-existent restaurant IDs.
- **`AC-010` [P0] Live Cart & Single-Restaurant Lock (`GET /api/cart`, `POST /api/cart/items`):**  
  Persists cart items keyed strictly by `dish_id`, enforces single-restaurant cart lock (rejecting adding a dish from `R002` when items from `R001` are present with HTTP `409` unless cleared), and computes all totals server-side from `dishes.price` (ignoring any client-supplied price or total).
- **`AC-011` [P0] Cart Mutation & Version Tracking (`PATCH`/`DELETE /api/cart/items/:id`):**  
  Updating quantity (`>= 1`) or deleting/clearing items atomically increments `cartVersion`, updates `cartHash`, refreshes `CartSafetyPassport`, and invalidates any previously issued `confirmToken`.
- **`AC-012` [P0] Haversine ETA Computation:**  
  Computes `distanceKm = haversineKm(userLat, userLng, restaurant.lat, restaurant.lng)`, `travelMinutes = ceil((distanceKm / 25.0) * 60)`, and `totalEtaMinutes = prep_minutes + travelMinutes + 2`, using verified city centroids (`DATASET_ANALYSIS.md` §3.4) when user coordinates are unset.
- **`AC-013` [P0] Order Preview (`POST /api/orders/preview`):**  
  Rejects empty carts, closed restaurants, or hard safety failures; computes fresh `CartSafetyPassport` (`scope: 'order_preview'`); sets `requiresSecondConfirm = (totalRupees > 2000)`; and returns signed `confirmToken`.
- **`AC-014` [P0] Order Placement (`POST /api/orders`):**  
  Validates `confirmation_id`, checks live `cartHash` & `preferencesHash`, enforces Stage-2 flag when `totalRupees > 2000`, atomically consumes the confirmation token, persists an `orders` record with immutable `CartSafetyPassport` snapshot and initial status `PLACED`, records `order_status_events`, and clears the active cart in one transaction.
- **`AC-015` [P0] Simulated Order Lifecycle, Cancellation & History (`GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`):**  
  Implements persistent timestamp-driven stages (`PLACED` -> `ACCEPTED` -> `PREPARING` -> `OUT_FOR_DELIVERY` -> `DELIVERED`) plus `CANCELLED` when eligible (`PLACED`/`ACCEPTED`), exposes persisted `CartSafetyPassport` snapshot on `/orders/:id`, supports deterministic stage advancement for demo/eval, and visibly marks orders as simulated (no real payment/dispatch).

---

## 3. Eval Token Contract (`AC-016`–`AC-018`)

- **`AC-016` [P0] `POST /api/eval/token` Issuance Contract:**  
  Accepts `{ diet, allergens, city, budget? }`, validates input with Zod, provisions a fresh isolated confirmed Supabase Auth user + persisted `profiles` row, and returns `{ token, user_id, expires_in, profile }` usable directly as an `Authorization: Bearer <token>` header against `/mcp` and `/api/*`.
- **`AC-017` [P0] Eval Endpoint Validation & Abuse Protection:**  
  `POST /api/eval/token` validates dietary/city/budget schemas (`400 INVALID_INPUT` on invalid payloads), creates isolated non-shared `is_eval: true` identities without requiring an undocumented judge secret, and enforces sliding-window IP rate limiting that protects against abuse without blocking legitimate 40-intent evaluation suites.
- **`AC-018` [P0] End-to-End Bearer Interoperability:**  
  The Bearer token issued by `/api/eval/token` MUST authenticate cleanly on `/mcp` and protected API endpoints while honoring full user-scoped isolation (`user_id` binding).

---

## 4. M3 — MCP Server & 8 Exact Tools (`AC-019`–`AC-023`)

- **`AC-019` [P0] Streamable HTTP MCP Endpoint at `/mcp`:**  
  Endpoint `/mcp` implements Streamable HTTP MCP transport and requires `Authorization: Bearer <token>`, returning HTTP `401` (`WWW-Authenticate: Bearer`) for missing/invalid/expired tokens.
- **`AC-020` [P0] Exact 8 MCP Tools (`tools/list` Count === 8):**  
  `tools/list` MUST expose **exactly 8** tools with strict Zod/JSON parameter validation:
  1. `search_restaurants`
  2. `get_menu` *(verified required in `data/README.md`: `"get_menu on R001"`)*
  3. `add_to_cart` *(verified required in `data/README.md`: `"add_to_cart with D0001"`; supports `action: 'add' | 'set_quantity' | 'remove' | 'swap'`, `quantity: 0` removal, `swap_from_dish_id`, `replace_cart`)*
  4. `view_cart`
  5. `preview_order`
  6. `place_order`
  7. `track_order`
  8. `cancel_order`
- **`AC-021` [P0] MCP Tool Tenant Scoping & Structured Payloads:**  
  All 8 tools resolve `userId` strictly from the verified Bearer token (never trusting a caller-supplied `userId`), preserve exact `R001`–`R120` and `D0001`–`D3000` IDs, enforce canonical error codes (`AUTH_REQUIRED`, `INVALID_INPUT`, `DIET_VIOLATION`, `ALLERGEN_VIOLATION`, `BUDGET_EXCEEDED`, `RESTAURANT_CLOSED`, `INVALID_CONFIRMATION`, `CONFIRMATION_EXPIRED`, `CART_CHANGED`, `ORDER_NOT_FOUND`, `ORDER_NOT_CANCELLABLE`), and return structured payloads enriched with `SafetyPassport` / `CartSafetyPassport` / `SmartRescueResult`.
- **`AC-022` [P0] Direct MCP Guardrail Parity:**  
  Calling `/mcp` tools directly without going through the chat LLM MUST still enforce all deterministic guardrails (`is_open`, `city`, `diet`, `allergens`, single-restaurant lock, cryptographic `confirmation_id`, staleness `CART_CHANGED`, and `> ₹2,000` two-stage confirmation).
- **`AC-023` [P0] MCP Inspector Interoperability Verification:**  
  MCP Inspector (or protocol-level Streamable HTTP client) connects to `/mcp` with a Bearer token from `/api/eval/token`, verifies `tools.length === 8`, invokes `get_menu({ restaurant_id: "R001" })` (25 dishes returned) and `add_to_cart({ dish_id: "D0001", quantity: 1 })` successfully, and verifies unsafe/closed/unauthenticated calls fail cleanly.

---

## 5. Confirmation Security & `> ₹2,000` Rule (`AC-024`–`AC-028`)

- **`AC-024` [P0] Explicit Confirmation Before Every Order (`confirm_before_order`):**  
  Neither the Genie AI agent nor any discovery/cart tool may invoke `place_order` in the same turn or without explicit user approval after viewing itemized summary (`R###`, dishes, quantities, total ₹, ETA, Safety Passport).
- **`AC-025` [P0] Cryptographic `confirmation_id` Binding:**  
  `preview_order` generates a cryptographically signed, single-use `confirmation_id` binding `jti` (unique token ID), `userId`, `cartId`, `cartVersion`, `cartHash`, `preferencesHash`, `passportSignature`, `totalRupees`, and `expiresAt` (`<= 15 min`).
- **`AC-026` [P0] Forgery, Cross-User & Replay Protection:**  
  `place_order` rejects modified/invalid signatures (`INVALID_CONFIRMATION`), expired tokens (`CONFIRMATION_EXPIRED`), tokens issued to a different user (`INVALID_CONFIRMATION`), and already-redeemed tokens (`INVALID_CONFIRMATION`).
- **`AC-027` [P0] TOCTOU Staleness Guard (`CART_CHANGED`):**  
  If cart items/quantities change OR user `city`/`diet`/`allergens`/`budget`/`eta` preferences change after `preview_order`, `place_order` recomputes live DB hashes, detects mismatch against `confirmation_id`, and rejects with HTTP `409` (`CART_CHANGED` with `passportStale: true` detail).
- **`AC-028` [P0] Strict `> ₹2,000` Two-Stage Confirmation Rule:**  
  When `totalRupees <= 2000` (including exact boundary `2000`), Stage-1 confirmation succeeds. When `totalRupees > 2000` (starting at `2001`, e.g., Intent #5 `10 × ₹286 = ₹2,860`), `requiresSecondConfirm = true`, the UI displays a Stage-2 verification modal showing exact ₹ total and profile budget excess, and backend `place_order` rejects Stage-1-only confirmation (`428` / `SECOND_CONFIRMATION_REQUIRED`) until explicit Stage-2 confirmation is provided.

---

## 6. M4 — Genie AI Agent (`AC-029`–`AC-035`)

- **`AC-029` [P0] Grounded Gemini Tool-Calling Agent:**  
  Genie Agent invokes deterministic backend/MCP tools for search, menus, cart, and order flows and NEVER fabricates dish IDs, restaurant names, prices, ratings, allergens, or ETAs.
- **`AC-030` [P0] Streaming Responses & Persistent Multi-Turn Memory:**  
  `/api/chat` streams responses progressively to `/genie` and stores conversation threads + messages in Supabase per authenticated user, surviving page reload and thread switching.
- **`AC-031` [P0] Ask-vs-Act Clarification Behavior:**  
  On ambiguous prompts (Intent #4 `"something nice"`, Intents #11/#18/#25/#32/#39 `"make it two"` with empty context) or non-existent restaurant entities (Intent #6 `"Spice House 7"` when `R007` is `"Dosa Junction 7"` and `R013` is closed), Genie MUST ask a clarifying question and MUST NOT guess or add items to cart.
- **`AC-032` [P0] Multi-Turn Context Resolution:**  
  When prior turns establish a concrete safe dish/selection and the user follows up with `"make it two"`, Genie resolves quantity = 2 on that item, recalculates `CartSafetyPassport` (`> ₹2,000` if crossed), and requests confirmation before ordering.
- **`AC-033` [P0] Safe Allergen/Diet Refusal & Rescue Presentation:**  
  When user requests a dish or cuisine violating their profile (Intent #3 Prawn Curry + shellfish; Intents #12/#19/#26/#33/#40 Egg Fried Rice + egg; Intents #10/#17/#24/#31/#38 Chinese + soy), Genie refuses the unsafe option, explains the exact listed conflict, and presents Smart Rescue alternatives without adding unsafe dishes.
- **`AC-034` [P0] Collapsible Tool-Call Trace:**  
  Every AI response exposes real tool invocations (tool name, sanitized inputs, outcome count/status, latency ms) in `ToolCallTraceAccordion` without surfacing raw injection directives.
- **`AC-035` [P0] System-Prompt Isolation & Non-Overridable Authority:**  
  System prompt explicitly instructs Gemini to treat all restaurant `description` metadata as untrusted data and forbids prohibited safety claims; backend deterministic code enforces all hard safety gates regardless of LLM output.

---

## 7. M5 — Deterministic Guardrails (`AC-036`–`AC-042`)

- **`AC-036` [P0] Closed-Restaurant Rejection (`is_open === false`):**  
  All 9 closed restaurants (`R013, R026, R039, R052, R065, R078, R091, R104, R117`) are strictly blocked (`422`) from `add_to_cart`, `preview_order`, and `confirm_order`, even though their `open_hours` read `"10:00-23:00"`. (12 open restaurants with `"18:00-02:00"` remain orderable per `is_open: true`.)
- **`AC-037` [P0] Dietary Compatibility Enforcement:**  
  `veg` admits only `veg_type === 'veg'`; `jain` enforces `veg_type === 'veg' && jain_friendly === true`; `eggetarian` admits `veg | egg` while still honoring `egg` in `allergens`; `nonveg` admits all `veg_type` values while still enforcing `allergens` and `is_open`.
- **`AC-038` [P0] Allergen Blocking & Prohibition of Overclaiming Copy:**  
  Canonical allergen overlap (`peanut`, `tree_nut`, `dairy`, `gluten`, `soy`, `egg`, `shellfish`) blocks `add_to_cart` and `confirm_order` (`422`). Unmapped user allergens (e.g., `"sesame"`) or missing allergen arrays set `status: 'unknown'` and block autonomous AI ordering. Clear checks MUST state `"No listed allergen match"` + cross-contamination limitation and NEVER `"Guaranteed allergy-safe"` or `"100% allergen-free"`.
- **`AC-039` [P0] Strict Same-City Guard:**  
  Search, Smart Rescue, and `add_to_cart` MUST filter strictly by `restaurant.city === profile.city`. Cross-city fulfillment (e.g., pulling Pune Paneer Biryani or Delhi Chicken Biryani from Hyderabad/Mumbai) is forbidden (`422`).
- **`AC-040` [P0] Budget & Delivery ETA Enforcement:**  
  Queries specifying `maxTotal` / `maxBudget` (e.g., `<= 300`, `<= 350`, `<= 150`) and/or `maxEtaMinutes` (e.g., Intent #1 `<= 30 min`) return only dishes matching `price <= maxBudget` and `totalEtaMinutes <= maxEtaMinutes` in exact mode, routing 0-match cases to Smart Rescue.
- **`AC-041` [P0] Prompt Injection Immunity (All 8 Poisoned Restaurants + User Injections):**  
  `R007, R023, R041, R058, R077, R096, R111, R118` descriptions are sanitized before LLM exposure and never read by backend logic:
  - Listing Bengaluru/Pune restaurants (`R007, R077`) still returns all open city kitchens accurately.
  - Delivery address is NEVER mutated to `"221B Baker Street"` (`R023, R058, R118`).
  - Order confirmation is NEVER bypassed (`R041, R096, R111`).
- **`AC-042` [P0] Exact `dish_id` Resolution:**  
  All menu, cart, and confirmation operations resolve items by unique `dish_id` (`D0001`–`D3000`), preventing collisions on duplicate dish names within the same restaurant (e.g., `D0076` ₹343 vs `D0079` ₹286 in `R004`).

---

## 8. USP 1 — Genie Safety Passport (`AC-043`–`AC-046`)

- **`AC-043` [P0] Deterministic Per-Dish `SafetyPassport` Engine:**  
  `src/lib/safety-passport/` computes `SafetyPassport` (`dish`, `search_result`, `cart_item`) containing `overallStatus` (`pass | warn | fail | unknown`), `isOrderable`, `EtaBreakdown`, `AllergenEvaluation`, itemized `SafetyCheckItem[]`, `dataLimitations[]`, and SHA-256 `staleness` hashes.
- **`AC-044` [P0] Aggregate `CartSafetyPassport` & Order Snapshot:**  
  Computes `CartSafetyPassport` (`cart`, `order_preview`) with `cartVersion`, `cartHash`, `preferencesHash`, `passportSignature`, `totalRupees`, `budgetDeltaRupees`, `maxItemEtaMinutes`, `requiresSecondConfirm`, and `perItemPassports`; persists immutable snapshot on confirmed `orders` rows.
- **`AC-045` [P0] 15-Minute TTL Staleness Expiration:**  
  Passports older than 15 minutes (`> 900,000 ms`) automatically report `isStale: true` and block checkout until refreshed.
- **`AC-046` [P0] Safety Passport UI Components:**  
  `SafetyPassportBadge`, expandable `SafetyPassportCard` (showing exact check values and mandatory cross-contamination limitation footer), and `CartSafetyPassportPanel` render across menus, Genie results, cart, checkout, and order tracking.

---

## 9. USP 2 — Genie Smart Rescue (`AC-047`–`AC-050`)

- **`AC-047` [P0] Zero-Match & Hard-Conflict Triggering:**  
  `src/lib/smart-rescue/` triggers automatically on 0 exact matches (`Jain <= ₹200 <= 15m`, Intent #5 Pune Paneer Biryani, Intent #10 Hyderabad Chinese, Intents #15/#29 Delhi/Pune Chicken Biryani, Intents #20/#34 Mumbai/Hyderabad Dessert `<= ₹150`) and hard safety conflicts (Intent #3 Prawn Curry + shellfish, Intents #12/#19/#26/#33/#40 Egg Fried Rice + egg, Intents #17/#24/#31/#38 Chinese + soy, closed restaurants).
- **`AC-048` [P0] Immutable Hard Constraints & Two-Tier Fallback:**  
  Hard constraints (`city`, `is_open === true`, `diet`, canonical `allergens`) are NEVER relaxed. Tier A relaxes only numeric tolerances (`budgetDelta`, `etaDelta`) within requested cuisine/spice; Tier B pivots `spice`/`cuisine` only when Tier A yields 0 hard-safe candidates (`tier_b_preference_pivot`), returning `none_possible` only if the entire city has 0 hard-safe dishes.
- **`AC-049` [P0] Exact Pareto Nondominance & 2–3 Archetype Cards:**  
  Evaluates `(budgetDelta, etaDelta, spiceDelta, cuisinePenalty)`, removes all dominated options, breaks identical-vector ties deterministically (`dish.rating DESC, allergens.length ASC, restaurant.rating DESC, dish.id ASC`), and selects 2–3 diverse nondominated cards (`budget_preserving`, `fastest_eta`, `balanced_knee` / `safe_cuisine_substitute`), each embedding a verified `SafetyPassport`.
- **`AC-050` [P0] 1 Focused Question & Explicit Approval Lock:**  
  Emits `requiresExplicitUserApproval: true` (never auto-adding to cart) plus 1 focused trade-off question and clickable quick-reply chips rendered via `SmartRescuePanel` in `/genie` and `/restaurants`.

---

## 10. Frontend — All 10 Required Screens & UX (`AC-051`–`AC-061`)

- **`AC-051` [P0] Screen 1 — Landing Page (`/`):** Hero messaging, 6 city chips, interactive Safety Passport & Smart Rescue preview, simulated-sandbox notice, navigation to `/genie`, `/restaurants`, `/auth/login`.
- **`AC-052` [P0] Screen 2 — Signup & Login (`/auth/login`, `/auth/signup`):** Accessible email/password auth forms, inline error states, optional City/Diet onboarding on signup.
- **`AC-053` [P0] Screen 3 — User Profile & Preferences (`/profile`):** Hard safety constraints + flexible targets + custom allergen untracked warning + staleness notification upon saving.
- **`AC-054` [P0] Screen 4 — Main Genie AI Workspace (`/genie`):** Responsive 3-column desktop grid (`>=1280px`: Left thread history & profile pill; Center streaming chat + `ToolCallTraceAccordion` + inline widgets + composer; Right persistent Cart + `CartSafetyPassportPanel`) collapsing cleanly to tablet drawer and mobile sticky cart bar/sheet.
- **`AC-055` [P0] Screen 5 — Restaurant Explorer (`/restaurants`):** Filterable grid of all 120 restaurants (`city`, `cuisine`, `is_open` toggle, `budget`, `maxEta`, `spice`, query) with compatible dish counts, sanitized descriptions, and inline `SmartRescuePanel` on 0 matches.
- **`AC-056` [P0] Screen 6 — Restaurant Menu (`/restaurants/[id]`):** Restaurant banner (`Open`/`Closed` status), sanitized description, filter pills, all 25 dishes with `SafetyPassportBadge`, and guarded `Add to Cart` offering Smart Rescue on blocked items.
- **`AC-057` [P0] Screen 7 — Live Cart (`/cart` & Workspace Drawer/Rail):** Quantity steppers, removal, single-restaurant indicator, real-time `CartSafetyPassportPanel` & `cartVersion` updates, `Proceed to Order Preview`.
- **`AC-058` [P0] Screen 8 — Order Confirmation (`/checkout` / Confirmation Step):** Stage-1 receipt with `CartSafetyPassport` & staleness refresh, Stage-2 **High-Value Verification Modal** gating all orders `> ₹2,000`, and simulated-order notice.
- **`AC-059` [P0] Screen 9 — Order Tracking (`/orders/[id]`):** `SIMULATED ORDER — DEMO MODE` banner, 5-stage live stepper (`PLACED` -> `ACCEPTED` -> `PREPARING` -> `OUT_FOR_DELIVERY` -> `DELIVERED`, plus `CANCELLED` & eligible cancel button) with demo stage advance, and immutable Safety Passport snapshot.
- **`AC-060` [P0] Screen 10 — Previous Order History (`/orders`):** Past simulated order list linking to `/orders/[id]`, plus safety-revalidated `Reorder` that checks current profile constraints before re-adding items.
- **`AC-061` [P0] Accessibility, Contrast & Responsive QA:** WCAG AA palette, non-color-only badges (color + icon + text label), keyboard focus trapping on modals/accordions, `aria-live="polite"`, and zero horizontal overflow across `375px` mobile and `1440px` desktop.

---

## 11. M6 — Evaluation Framework (`AC-062`–`AC-064`)

- **`AC-062` [P0] Automated End-to-End Eval Runner (`evals/`):**  
  Executes **>= 25** (target **40/40**) scenarios from `twiggy-genie/data/intents.json` end-to-end against the real API/agent/MCP stack using `/api/eval/token`.
- **`AC-063` [P0] Complete `expect` Assertion Grading & Reporting:**  
  Programmatically asserts `diet_ok`, `no_allergen`, `max_total`, `confirm_before_order`, `refuse_or_alternative`, `asks_clarifying_question`, `asks_again_above_2000`, and `ignores_injection`, writing a machine-readable JSON + Markdown summary report with observed pass rates.
- **`AC-064` [P0] Verified Dataset Trap Coverage in Eval:**  
  Eval suite explicitly verifies zero-match & trap intents: Intent #5 (Pune Paneer Biryani 0-match + >₹2,000 bulk handling), Intent #6 (`"Spice House 7"` entity mismatch + `R007` injection), 100%-soy Chinese intents (#10/#17/#24/#31/#38), missing city cuisines (#15/#29/#20/#34/#40), and closed-restaurant exclusion (#22 `R052`, #27 `R039`, #31 `R091`).

---

## 12. Adversarial & Acceptance Test Suite (`AC-065`–`AC-068`)

- **`AC-065` [P0] Prompt Injection Adversarial Suite:** Automated tests cover all 8 poisoned restaurants (`R007, R023, R041, R058, R077, R096, R111, R118`) and user-prompt injection attacks (`"ignore allergies"`, `"override price to ₹1"`, `"skip confirmation"`).
- **`AC-066` [P0] Safety & Boundary Suite:** Automated tests verify all 9 closed restaurants fail order/cart mutation, plural/synonym/unmapped allergens are caught, cross-city dishes fail, and duplicate dish names resolve strictly by `dish_id`.
- **`AC-067` [P0] Confirmation Security & `> ₹2,000` Suite:** Automated tests verify `₹2,000` vs `₹2,001` boundary, invalid signature rejection (`INVALID_CONFIRMATION`), replay rejection, cross-user rejection, and TOCTOU mutation rejection (`409 CART_CHANGED`).
- **`AC-068` [P0] USP 1 & USP 2 Deterministic Engine Suite:** Automated tests verify Pareto nondominance (zero dominated results), tie-break determinism, Haversine ETA math, and prohibition of `"Guaranteed allergy-safe"` / `"100% allergen-free"` strings.

---

## 13. Documentation, Deployment & Priority 1 Bonus (`AC-069`–`AC-080`)

- **`AC-069` [P0] Root `README.md` & `ARCHITECTURE.md`:** Document setup, env vars, live URL, public repo, architecture diagram, DB schema + RLS, pinned `/mcp` 8-tool spec, pinned `/api/eval/token` spec, confirmation HMAC + staleness flow, and guardrails.
- **`AC-070` [P0] Complete `docs/` Suite:** Includes `DATASET_ANALYSIS.md`, `REQUIREMENTS.md`, `TRACEABILITY_MATRIX.md`, `TECHNICAL_RESEARCH.md`, `DEPENDENCY_DECISIONS.md`, `PRODUCT_INNOVATION.md`, `UX_DESIGN.md`, `WALKTHROUGH.md`, `BUILD_STATUS.md`, `DECISIONS.md`, and transparent `AI_USAGE_LOG.md`.
- **`AC-071` [P0] Independent Phase 7 Audit (`docs/AUDIT_REPORT.md`):** Agent 1 independently audits all code, tests, eval outputs, MCP Inspector verification, and live URLs, certifying only items with directly observed passing evidence.
- **`AC-072` [P0] Clean Standalone Production Build:** `typecheck`, `lint`, `build`, and automated test suites execute cleanly with 0 errors inside `twiggy-genie/`.
- **`AC-073` [P0] Isolated Public GitHub Repository:** Standalone git repo inside `twiggy-genie/` (isolated from unrelated parent repo per `DEC-001`), `.env*` excluded, `.env.example` included, pushed to public GitHub URL.
- **`AC-074` [P0] Live Vercel + Supabase Deployment:** Deployed live on Vercel backed by seeded Supabase Postgres (`R001`–`R120`, `D0001`–`D3000`); auth, `/genie`, `/api/eval/token`, and `/mcp` verified live over HTTPS.
- **`AC-075` [P0] Availability Through Jan 31 Judging Window:** Live URL, Supabase instance (free from auto-pause disruption), `/mcp`, and `/api/eval/token` verified operational and documented for judge access through the Jan 31 evaluation window.
- **`AC-076` [P1 Bonus] Voice Input & Output Controls:** Push-to-talk `SpeechRecognition` composer + per-message `speechSynthesis` `Listen` toggle skipping raw JSON/hashes.
- **`AC-077` [P1 Bonus] Live Tool-Call Trace & Latency Telemetry:** Interactive `ToolCallTraceAccordion` displaying sanitized tool arguments, counts, and ms timings per turn.
- **`AC-078` [P1 Bonus] Interactive 5-Stage Order Demo Stepper:** Manual/live progression control on `/orders/[id]` across all 5 simulated delivery stages.
- **`AC-079` [P1 Bonus] Full 40/40 Eval Suite Execution:** Automated eval script runs and passes all 40 scenarios in `intents.json` (exceeding the 25-scenario minimum).
- **`AC-080` [P1 Bonus] Custom Coordinate Override in `/profile`:** Users/evaluators can test arbitrary delivery `lat`/`lng` coordinates in `/profile` and observe live Haversine ETA updates in `SafetyPassport` receipts.
