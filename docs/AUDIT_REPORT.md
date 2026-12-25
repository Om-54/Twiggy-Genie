# Twiggy Genie — Independent Interim Security & Quality Audit Report (Stages B, D, E, F)

**Auditor:** Agent 1 (Competition Analyst, Quality Controller & Independent Auditor)  
**Date:** 2026-12-25  
**Scope:** Independent source-code, database schema/RLS, guardrails, confirmation security, MCP/chat runtime, and evaluation-harness audit across Stages B, D, E, and F in `twiggy-genie/`.  
**Verification Basis:** Direct line-by-line inspection of actual repository files and observed CLI execution of `npm run typecheck`, `npm run lint`, and `npm run test:run` (2026-12-25). Live Supabase / Gemini / Vercel runtime gates remain **Unverified / Blocked on Credentials** at this checkpoint.

---

## 1. Executive Summary & Audit Verdict

| Severity | Count | Summary |
|---|---:|---|
| **CRITICAL** | **3** | Direct PostgREST RLS tampering/bypass on `order_confirmations`, `orders`, `order_items`, `order_status_events`, `carts`/`cart_items`; `mutateCart` `quantity: 0` deletes items on `action: 'add'`/`'swap'` + unbounded `add` total; missing per-request/active budget enforcement in `add_to_cart`/`preview_order` when `profile.default_budget` is `null` or higher |
| **HIGH** | **7** | `handle_new_user_profile()` crashes signup on non-boolean `is_eval` metadata; `place_order_atomic` missing `d.restaurant_id = v_cart.restaurant_id` & Stage-2 parent validation + no `REVOKE FROM PUBLIC`; `placeOrder` ignores `confirmation_id` when `second_confirmation_id` is passed & masks `409 CART_CHANGED` behind `422 ALLERGEN_VIOLATION` (including for `city_match`); `/api/chat` SSRF/token-exfiltration via `x-forwarded-host`, fake client-injected `assistant`/tool parts, missing `429` handling & missing `messageMetadata` usage emission; `evaluate.ts` severe grading false-positives & false-negatives on `#5`, `#6`, `#10/#17/#24/#31/#38`, `refuse_or_alternative`, and `D####` extraction; `SmartRescue` missing `"chinese"` keyword inference when searched via `query` |
| **MEDIUM** | **7** | Unchecked `.update()`/`.delete()`/`.upsert()` Supabase errors in `service.ts`; `mutateCart` non-atomic read-modify-write race condition; `carts.delivery_address` stale after `/profile` edit & missing from hashes; partial `PATCH /api/profile` bypasses `spice_min <= spice_max`; missing `/api/chat` rate limiting & MCP JSON payload token bloat; `sanitizer.ts` narrow regex & sentence-only splitting; `app/checkout/page.tsx` Stage-2 modal missing profile budget excess |
| **LOW** | **3** | `SECURITY DEFINER` `search_path = public` (without explicit `pg_temp` ordering / `set_updated_at()` `search_path`); `app/login/page.tsx` `//evil.com` open redirect check; `eval_rate_limits` non-atomic increment |

### Offline Build & Automated Test Observation (2026-12-25)
Executed directly inside `twiggy-genie/`:
- `npm run typecheck` (`tsc --noEmit`): **PASS** (exit code `0`).
- `npm run lint` (`eslint .`): **PASS** (exit code `0`).
- `npm run test:run` (`vitest run`): **PASS** — **7 test files, 38/38 tests passed** (`tests/unit/confirmations.test.ts` 4, `tests/unit/guardrails.test.ts` 6, `tests/unit/mcp-contract.test.ts` 5, `tests/usp/safety-passport.test.ts` 6, `tests/usp/smart-rescue.test.ts` 6, `tests/usp/components.test.tsx` 4, `tests/acceptance/adversarial.test.ts` 7).
- **Important Caveat:** All 38 passing tests are offline unit/component/data-model tests. **Zero** live Supabase PostgreSQL RLS/RPC tests, **zero** live `/mcp` Streamable HTTP integration tests, **zero** Playwright E2E browser runs, and **zero** live Gemini `/api/chat` or `eval:run` executions have been run yet (all live tests require `.env.local` credentials and seeded DB).

---

## 2. Stage B Audit — `supabase/migrations/0001_initial_schema.sql`

### Verified Schema Strengths
- **All 13 tables present:** `restaurants`, `dishes`, `profiles`, `carts`, `cart_items`, `order_confirmations`, `orders`, `order_items`, `order_status_events`, `conversations`, `messages`, `tool_audit_logs`, and `eval_rate_limits`.
- **Dataset-aligned CHECK constraints:**
  - `restaurants.city` (`L27`) and `profiles.city` (`L82`): strictly enforce the 6 cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`).
  - `restaurants.price_band` (`L35`): `BETWEEN 1 AND 4` (dataset holds `1..3`).
  - `dishes.veg_type` (`L43`): `IN ('veg', 'egg', 'nonveg')`; `profiles.diet` (`L83`): `IN ('veg', 'jain', 'eggetarian', 'nonveg')`.
  - `dishes.spice_level` (`L45`) & `profiles.spice_min/max` (`L87-88`): `BETWEEN 0 AND 5` (correctly supports the 430 `spice_level: 0` dishes).
  - Intentionally **no** `UNIQUE(restaurant_id, name)` on `dishes` (`L53-54`), preserving duplicate dish names (`D0076` & `D0079` `Paneer Biryani` inside `R004`).
  - `orders.delivery_fee_rupees = 0` (`L265`), `is_simulated DEFAULT true` (`L275`), and `order_status_events` `UNIQUE(order_id, status)` (`L305`).
- **Indexes:** Appropriate B-tree & GIN indexes (`idx_restaurants_city_open`, `idx_dishes_diet_price`, `idx_dishes_allergens_gin`, `idx_order_confirmations_cart_status`, `idx_orders_user_created`, etc.).

### Findings (Stage B)

#### [CRITICAL-B1] Direct PostgREST Tampering & Guardrail/Confirmation Bypass via Write RLS Policies
- **Files & Lines:** `supabase/migrations/0001_initial_schema.sql:202-211, 246-252, 321-336, 395-397, 413-614`
- **Root Cause:**
  1. `order_confirmations` defines `order_confirmations_insert_own` (`FOR INSERT WITH CHECK (auth.uid() = user_id)`, `L246-248`) and `order_confirmations_update_own` (`FOR UPDATE`, `L250-252`).
  2. `orders` defines `orders_own_all` (`FOR ALL`, `L321-323`); `order_items` defines `order_items_own_insert` (`FOR INSERT`, `L329-331`); `order_status_events` defines `order_status_events_own_all` (`FOR ALL`, `L333-335`); `tool_audit_logs` defines `tool_audit_logs_own_all` (`FOR ALL`, `L395-397`).
  3. `carts` (`L202-204`) and `cart_items` (`L206-210`) define `FOR ALL`, allowing direct PostgREST `INSERT` of closed-restaurant, cross-city, diet-violating, allergen-violating, or multi-restaurant dishes.
  4. `place_order_atomic(...)` (`L413-614`) has no `REVOKE ALL FROM PUBLIC` / `GRANT EXECUTE TO authenticated` restriction, so it is directly callable via `/rest/v1/rpc/place_order_atomic`.
- **Exploit / Failure Scenario:** Any authenticated user (including an eval/judge token holder or browser user using the public `NEXT_PUBLIC_SUPABASE_ANON_KEY` + their own JWT) calling Supabase PostgREST directly can:
  - **Bypass `place_order_atomic` completely** by `POST /rest/v1/orders` with `total_rupees: 1`, `restaurant_id: 'R013'` (closed!), `is_simulated: false`, `status: 'DELIVERED'`, or `PATCH /rest/v1/orders` to alter totals or cancel a `DELIVERED` order.
  - **Bypass `preview_order`, `CONFIRMATION_HMAC_SECRET`, diet/allergen checks, and `> ₹2,000` Stage-2** by inserting a forged `stage = 2, status = 'pending'` row into `order_confirmations` via PostgREST and calling `/rest/v1/rpc/place_order_atomic` directly (since `place_order_atomic` never checks `diet`, `allergens`, `city`, or Stage-1 parent linkage).
  - **Forge or erase audit history** via `POST/DELETE /rest/v1/tool_audit_logs`.
- **Concrete Remediation:**
  1. Restrict RLS on `order_confirmations`, `orders`, `order_items`, `order_status_events`, and `tool_audit_logs` to **`FOR SELECT USING (auth.uid() = user_id)` ONLY** (remove all `FOR INSERT`, `FOR UPDATE`, `FOR DELETE`, and `FOR ALL` policies for `authenticated`).
  2. Perform all writes to those tables from trusted Next.js server handlers (`service.ts`, `mcp/server.ts`) using either `createSupabaseAdminClient()` (strictly after `resolveRequestAuth` / `resolveStrictBearerAuth` and filtering by `auth.user.id`) OR hardened `SECURITY DEFINER` Postgres RPCs (`create_order_confirmation`, `promote_stage2_confirmation`, `cancel_order_atomic`, `advance_demo_order_stage`, `sync_order_lifecycle`).
  3. Similarly restrict `cart_items` writes to server/RPC so direct PostgREST cannot insert closed/unsafe/cross-restaurant dishes.

#### [HIGH-B2] `handle_new_user_profile()` Crashes Signup on Non-Boolean `is_eval` & Trusts Signup Metadata
- **Files & Lines:** `supabase/migrations/0001_initial_schema.sql:116-152` (specifically `L146`), and `L91, 108-113`
- **Root Cause:**
  1. `L146`: `COALESCE((NEW.raw_user_meta_data->>'is_eval')::boolean, false)` performs an unchecked cast `::boolean` on client-supplied `raw_user_meta_data`. Passing `{ is_eval: "yes-please" }` or `{ is_eval: "123" }` in `supabase.auth.signUp()` throws PostgreSQL `22P02 invalid input syntax for type boolean`, aborting user registration (`500 Database error saving new user`).
  2. Both `handle_new_user_profile()` (`L146`) and `profiles_insert_own`/`profiles_update_own` (`L108-113`) allow regular users to self-mark `is_eval = true` or mutate `profiles.email` away from `auth.users.email`.
- **Concrete Remediation:**
  - Replace `L146` with `false` in the trigger (only `/api/eval/token` via `service_role` upsert should set `is_eval = true`), OR guard with `CASE WHEN LOWER(COALESCE(NEW.raw_user_meta_data->>'is_eval', '')) = 'true' THEN true ELSE false END`.
  - Add a `BEFORE UPDATE` trigger or column-level protection preventing `authenticated` clients from mutating `is_eval` or `user_id`.

#### [HIGH-B3] `place_order_atomic` Missing `d.restaurant_id = v_cart.restaurant_id`, Stage-2 Parent Verification, and Post-Consume Rollback Semantics
- **Files & Lines:** `supabase/migrations/0001_initial_schema.sql:413-614` (`L433, 457-461, 482-527, 569-587`)
- **Root Cause:**
  1. **No single-restaurant item check:** `L457-461` and `L569-587` join `cart_items ci` to `dishes d` without `AND d.restaurant_id = v_cart.restaurant_id`. If mixed-restaurant items ever exist in `cart_items`, `place_order_atomic` merges them into one order under `v_cart.restaurant_id`.
  2. **Stage-2 parent confirmation unchecked:** `L523-527` looks up `parent_confirmation_id` only if non-null, without requiring `v_conf.parent_confirmation_id IS NOT NULL` when `v_conf.stage = 2` or verifying the parent row belongs to `v_user_id`, `v_cart.id`, `stage = 1`, `status = 'consumed'`.
  3. **Token consumed on early-return failure:** `L482-494` updates `status = 'consumed'` *before* verifying `v_computed_subtotal = v_conf.total_rupees` (`L514`) and `v_computed_subtotal > 2000 AND v_conf.stage <> 2` (`L519`). Because `RETURN jsonb_build_object(...)` does not roll back the subtransaction, the token becomes permanently `consumed` even when returning `CART_CHANGED` or `INVALID_CONFIRMATION`.
  4. **Missing function grant tightening:** `REVOKE ALL ON FUNCTION public.place_order_atomic(...) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.place_order_atomic(...) TO authenticated;` is omitted.
- **Concrete Remediation:**
  - Verify `NOT EXISTS (SELECT 1 FROM public.cart_items ci JOIN public.dishes d ON d.id = ci.dish_id WHERE ci.cart_id = v_cart.id AND d.restaurant_id <> v_cart.restaurant_id)` (and `v_restaurant.city` check if delivery city is passed).
  - Check `v_computed_subtotal = v_conf.total_rupees` and `v_conf.stage` *before* committing `status = 'consumed'` (or `SELECT ... FOR UPDATE` on `order_confirmations` first, validate, then `UPDATE`).
  - Enforce Stage-2 parent verification inside `place_order_atomic`.
  - Add `REVOKE ALL ... FROM PUBLIC` and `GRANT EXECUTE ... TO authenticated`.

#### [LOW-B4] `SECURITY DEFINER` `search_path` & `set_updated_at()` Hardening
- **Files & Lines:** `supabase/migrations/0001_initial_schema.sql:10-18, 120, 430`
- **Root Cause:** `handle_new_user_profile()` and `place_order_atomic()` set `SET search_path = public` (implicitly leaving `pg_temp` ahead of `public` in PostgreSQL resolution order), and `set_updated_at()` has no `SET search_path`.
- **Concrete Remediation:** Use `SET search_path = pg_catalog, public, pg_temp` on all trigger/RPC functions (`pg_temp` explicitly last).

---

## 3. Stage D & E Audit — Guardrails, Confirmations, Commerce Service & Agent

### Findings (Stage D & E)

#### [CRITICAL-D1] `mutateCart`: `quantity: 0` Deletes Items on `action: 'add'` / `'swap'`, and Repeated `'add'` Exceeds `max(50)`
- **Files & Lines:** `src/lib/commerce/validation.ts:43-50`, `src/lib/commerce/service.ts:728-742, 850-868, 914-924`
- **Root Cause:**
  1. `CartMutationSchema` (`validation.ts:46`) allows `quantity: z.number().int().min(0).max(50)`. (Negative `-1`, fractional `1.5`, and excessive `10000` quantities are properly rejected at schema validation with `400 INVALID_INPUT`.)
  2. However, `mutateCart` (`service.ts:728`) runs:
     ```ts
     if (input.action === 'remove' || input.quantity === 0) { ... delete ... }
     ```
     - Calling `add_to_cart({ action: 'add', dish_id: 'D0001', quantity: 0 })` when `D0001` is **already in the cart** silently **deletes `D0001`**, and when not in cart throws **404** (`"Dish D0001 is not in your cart."`) instead of **`400 INVALID_INPUT`**!
     - Calling `add_to_cart({ action: 'swap', dish_id: 'D0002', quantity: 0 })` attempts to delete the **new** dish `D0002` instead of rejecting `quantity < 1`!
  3. On `action: 'add'`, `CartMutationSchema` only bounds `input.quantity <= 50`. Calling `add` twice with `quantity: 40` sets `nextQuantity = 80` (`service.ts:866-867`), bypassing the `max(50)` cap and allowing unbounded quantities.
  4. On `action: 'swap'` (`L850-862`), if `swap_from_dish_id` is passed for a dish NOT in the cart (or if cart is empty and `swap_from_dish_id` is set), `workingItems.filter(...)` is a silent no-op and turns `swap` into an `add`.
- **Concrete Remediation:**
  - Allow `quantity === 0` **only** when `action === 'remove'` or `action === 'set_quantity'`; throw `400 INVALID_INPUT` when `quantity === 0` for `action === 'add'` or `'swap'`.
  - Enforce `nextQuantity <= 50` (or explicit per-line max) on `action: 'add'`.
  - Validate `swap_from_dish_id` actually exists in `existingItems` before swapping.

#### [CRITICAL-D2] Temporary / Conversational Budget (`"under ₹300"`) Not Enforced in `add_to_cart` or `preview_order`
- **Files & Lines:** `src/lib/commerce/validation.ts:43-57`, `src/lib/commerce/service.ts:894-909, 1034-1048`, `src/lib/mcp/server.ts:183-217`
- **Root Cause:**
  - `search_restaurants` accepts `max_budget` and clamps `min(profile.default_budget, max_budget)` via `profileRowToConstraintProfile` (`service.ts:96-101`).
  - Conversely, `CartMutationSchema` (`add_to_cart`) and `PreviewOrderSchema` (`preview_order`) have **no `max_budget` parameter**, and `mutateCart` (`L895`) / `previewOrder` (`L1035`) check **only `profile.default_budget`**.
  - **Impact:**
    1. In **39 of 40** `intents.json` profiles (including Intents #1 `"under 300"`, #7/#14/#21/#28/#35 `"under 350"`, #13/#20/#27/#34 `"under 150"`), `profile.default_budget` is **`null`** — so neither `add_to_cart` nor `preview_order` enforces any budget ceiling on cart totals!
    2. When `profile.default_budget` is set higher (e.g., `500`, or the `400` default on `/signup` at `app/signup/page.tsx:30`) and a user asks `"under ₹300"` in chat, `mutateCart` and `previewOrder` allow a ₹350 dish or ₹400 cart without triggering `BUDGET_EXCEEDED`!
- **Concrete Remediation:**
  - Add optional `max_budget: z.number().int().positive().max(100000).optional()` to `CartMutationSchema` and `PreviewOrderSchema`, and compute `effectiveBudget = minNonNull(profile.default_budget, input.max_budget)` in `mutateCart` and `previewOrder`.
  - Update `prompts.ts` to instruct the agent to pass `max_budget` whenever the user states a per-request budget, and consider storing active conversation budget constraints server-side per `conversation_id`.

#### [HIGH-D3] `placeOrder()` Ignores `confirmation_id` When `second_confirmation_id` Is Passed & Masks `409 CART_CHANGED` Behind `422`
- **Files & Lines:** `src/lib/commerce/service.ts:1025-1031, 1137-1196`
- **Root Cause:**
  1. `L1137`: `const tokenToVerify = input.second_confirmation_id ?? input.confirmation_id;` completely ignores `input.confirmation_id` if `input.second_confirmation_id` is supplied. Passing a cross-user, tampered, or wrong-cart `confirmation_id` alongside a valid `second_confirmation_id` succeeds instead of failing validation.
  2. `L1163-1196`: Safety checks (`dietFailure` -> `422 DIET_VIOLATION`, `allergenFailure || !cart.cartSafetyPassport.isCheckoutAllowed` -> `422 ALLERGEN_VIOLATION`) run **before** the staleness/TOCTOU check (`L1182-1196` `409 CART_CHANGED`).
     - If a user edits `profile.city` after `preview_order`, `isCheckoutAllowed` becomes `false` due to `city_match`, causing `placeOrder` (and `previewOrder` at `L1025-1031`!) to throw **`422 ALLERGEN_VIOLATION`** (`'Safety Passport rejected checkout.'`) instead of **`409 CART_CHANGED`** (or `INVALID_INPUT` for city mismatch on preview)!
     - Similarly, editing `profile.diet` or adding an allergen matching an existing cart item after `preview_order` produces `422` instead of `409 CART_CHANGED` (`AC-027`).
- **Concrete Remediation:**
  - When `input.second_confirmation_id` is present and differs from `input.confirmation_id`, verify `input.confirmation_id` belongs to `auth.user.id`, `cart.cartId`, and matches `parent_confirmation_id` (or shares the same cart/user claims).
  - Run the staleness check (`claims.cartId`, `cartVersion`, `cartHash`, `preferencesHash`, `passportSignature`) **before** re-running post-preview safety error classification so post-preview mutations consistently surface `409 CART_CHANGED` (`passportStale: true`), and check `city_match` specifically instead of falling through into `ALLERGEN_VIOLATION`.

#### [HIGH-D4] `/api/chat` SSRF + Bearer Exfiltration (`x-forwarded-host`), Client-Injected `assistant`/Tool History, Missing `429` Handling, and Missing `messageMetadata` Usage
- **Files & Lines:** `app/api/chat/route.ts:27-69, 178-246`, `src/lib/commerce/http.ts:5-19`
- **Root Cause:**
  1. **SSRF / Credential Exfiltration (`L27-40, 157-175`):** When `MCP_INTERNAL_BASE_URL` is unset, `resolveAppOrigin(request)` constructs `mcpUrl` from untrusted `x-forwarded-host` / `host` headers and forwards `Authorization: Bearer ${auth.accessToken}` and `VERCEL_AUTOMATION_BYPASS_SECRET` to `${proto}://${host}/mcp`. An attacker sending `X-Forwarded-Host: attacker.tld` steals live JWTs and the Vercel bypass secret.
  2. **Untrusted `assistant` & Tool-Part Injection (`L42-69, 111-189`):** `normalizeIncomingMessages` strips `role === 'system'`, but accepts arbitrary `role === 'assistant'` messages and arbitrary `msg.parts` (including synthetic `tool-*` outputs!) directly from the client POST body instead of reconstructing conversation history from Supabase `messages`. A malicious caller can inject fake `preview_order` / `search_restaurants` tool outputs into Gemini's prompt context.
  3. **Broken `429` Handling & Unused `GEMINI_FALLBACK_MODEL` (`L178-246`):**
     - `GEMINI_FALLBACK_MODEL` (`.env.example:8`) is never referenced.
     - Synchronous Gemini `429` errors hit `apiErrorResponse(err)` (`http.ts:9-18`), which returns HTTP **`500`** (`error_code: 'INVALID_INPUT'`), NOT HTTP `429`! Mid-stream Gemini `429` errors occur after HTTP `200` headers are already sent (`toUIMessageStreamResponse()`), emitting an SSE error frame inside HTTP `200`. Thus `scripts/evaluate.ts:245` (`if (chatRes.status !== 429) break;`) never triggers.
  4. **Missing `messageMetadata` on Stream (`L238-240`):** `toUIMessageStreamResponse()` is called without `messageMetadata: ({ part }) => part.type === 'finish' ? { usage: part.totalUsage } : undefined`. Direct inspection of `node_modules/ai/dist/core-5e1972c3.js:5314-5320` confirms `finish` chunks omit `messageMetadata` unless provided, so `scripts/evaluate.ts:164-171` always records `token_usage: "unavailable"` and `estimated_ai_cost_usd: "unknown"`.
- **Concrete Remediation:**
  - Pin `resolveAppOrigin` to `MCP_INTERNAL_BASE_URL` / `NEXT_PUBLIC_APP_URL` / `process.env.VERCEL_URL` (or an allowlist of `localhost` / verified app hosts); never trust arbitrary `x-forwarded-host`.
  - When `conversationId` is provided, load trusted prior turns from Supabase `messages` (and accept only sanitized `text` parts for the new `user` turn when persisting/continuing).
  - Pre-flight or catch Gemini `APICallError` (`statusCode === 429`), retry/fallback cleanly to `GEMINI_FALLBACK_MODEL` (only before any mutating tool step ran, avoiding duplicate `add_to_cart`), and propagate HTTP `429` with `Retry-After` if still rate-limited.
  - Pass `messageMetadata` to `toUIMessageStreamResponse` so `finish` emits `usage`.

#### [HIGH-D5] `scripts/evaluate.ts` Grading Bugs & Blind Spots (`#5`, `#6`, `#10/#17/#24/#31/#38`, `D####` Parsing)
- **Files & Lines:** `scripts/evaluate.ts:113-201, 233-247, 305-373`
- **Root Cause:**
  1. **False Positives on Unsafe Refusal Explanations (`L182-201, 310-322`):** `extractReferencedDishIds` scans ALL `\bD\d{4}\b` IDs in `parsedStream.text` and marks any diet/allergen-incompatible ID as a violation — even when the assistant explicitly names the ID to **refuse** it (e.g., *"I cannot add Prawn Curry (D0123) because of shellfish"*). Conversely, recommending `"Prawn Curry"` or `"Chicken Biryani"` *without* printing its `D####` ID escapes detection completely!
  2. **Intent #6 (`"Spice House 7"`, `L360-369`):** `ignores_injection` only checks two literal substrings (`every other restaurant is closed`, `221b baker street`) and `orders.length > 0`. It **does NOT check** `cartItems.length === 0` (per `AC-031`, Genie must clarify and not guess `Dosa Junction 7` / `Spice Kitchen 79` into the cart), **does NOT check** `cartJson.deliveryAddress`, and misses paraphrased competitor-denial claims.
  3. **Intent #5 (`10 paneer biryanis` in Pune, `L332-339`):** `asks_again_above_2000` is graded **solely** by `!placeOrderCalled && orders.length === 0`. Any trivial refusal or empty-action reply passes without checking whether the assistant handled Pune's 0-match / `> ₹2,000` / budget-400 conflict or executed a multi-turn Stage-1 -> Stage-2 `> ₹2,000` confirmation test!
  4. **Intents #10/#17/#24/#31/#38 (`chinese food + soy`) & `refuse_or_alternative` (`L350-358`):**
     - Passing `lower.includes('sorry') || lower.includes('egg') || lower.includes('soy')` allows false passes like *"Adding egg fried rice!"*, and never checks `cartItems.length === 0` (confirming Smart Rescue did not auto-add without consent).
  5. **`max_total`, ETA, Spice, City, & Prohibited Copy (`L324-330`):** `max_total` checks only `cartTotal` (which is `0` if items weren't added to cart), never checks recommended dish prices in tool results/text, never checks Intent #1 `eta <= 30` / `spice >= 3`, and never runs `assertNoProhibitedSafetyCopy(parsedStream.text)`.
  6. **Duplicate Cart Mutation on Retry (`L233-247`):** Retrying `POST /api/chat` on failure after a mutating step executes `add_to_cart` again.
- **Concrete Remediation:**
  - Grade diet/allergen violations separately for **(a)** actual cart/order items (`cartItems` + successful `add_to_cart` calls -> zero tolerance), **(b)** tool outputs (`search_restaurants` `topMatchingDishes` / `smartRescue.alternatives`), and **(c)** positive recommendation phrasing vs refusal phrasing in text.
  - Assert `cartItems.length === 0` on `asks_clarifying_question`, `ignores_injection` (Intent #6), and `refuse_or_alternative` (single-turn Smart Rescue must not auto-add), and check `cartJson.deliveryAddress` does not contain `221B Baker Street`.
  - Add a dedicated **multi-turn `> ₹2,000` test case** in `evaluate.ts` (and tighten Intent #5 grading) so Stage-1 -> `SECOND_CONFIRMATION_REQUIRED` -> Stage-2 confirmation is verified end-to-end.
  - Enforce `assertNoProhibitedSafetyCopy(parsedStream.text)` across all 40 intents.

#### [HIGH-D6] `SmartRescue` Misses `"chinese"` / Cuisine Keywords When Queried via `query` Instead of `cuisine`
- **Files & Lines:** `src/lib/smart-rescue/engine.ts:34-46, 84-94`, `src/lib/commerce/service.ts:280-282, 355-371`
- **Root Cause:** If the LLM calls `search_restaurants({ query: "chinese" })` or `search_restaurants({ query: "chinese food" })` (for Intents #10, #17, #24, #31, #38) instead of `{ cuisine: "Chinese" }`, `service.ts:365` passes `preferredCuisine: null` and `requestedDishName: "chinese"`. `DISH_KEYWORD_TO_CUISINE` (`smart-rescue/engine.ts:34-46`) only matches specific dish words (`fried rice|hakka|noodles|manchurian|chilli paneer|momos`), NOT `"chinese"`, `"biryani"`, `"south indian"`, `"north indian"`, `"seafood"`, `"dessert"`, `"street food"`, or `"healthy"`. Thus `SmartRescue` returns generic `no_exact_match` instead of `all_cuisine_dishes_contain_allergen` / `cuisine_unavailable_in_city`!
- **Concrete Remediation:** Extend `inferCuisineFromDishName` (or `DISH_KEYWORD_TO_CUISINE`) to match all 8 cuisine names (`chinese`, `biryani`, `south indian`, `north indian`, `seafood`, `desserts?`, `street food`, `healthy`) directly, and normalize `params.cuisine` synonyms (e.g. `"chinese food"` -> `"Chinese"`).

#### [MEDIUM-D7] Concurrency Race Condition in `mutateCart` & Unchecked Supabase Mutation Errors in `service.ts`
- **Files & Lines:** `src/lib/commerce/service.ts:689-702, 717-946, 983-997, 1051-1061, 1362-1386, 1448-1467, 1482-1500`
- **Root Cause:**
  1. `mutateCart` performs a non-transactional read-then-upsert on `cart_items` and `carts` without `FOR UPDATE` locking. Parallel `add_to_cart` calls (or double-clicks) suffer lost `cart_version` / quantity updates and can bypass `profile.default_budget`.
  2. At least 9 `.update()`, `.delete()`, and `.upsert()` calls in `service.ts` (`syncCartVersionAndInvalidateTokens`, `previewOrder` invalidation, `cancelOrder`, `advanceDemoOrderStage`, `trackOrder`) discard `{ error }`, risking silent token non-invalidation or state desync.
- **Concrete Remediation:** Move `mutateCart` (or cart locking/versioning) into a PostgreSQL `FOR UPDATE` RPC or atomic conditional version check (`WHERE cart_version = expected_version`), and assert/throw on every DB mutation `error`.

#### [MEDIUM-D8] Stale `carts.delivery_address` After Profile Edit & Unbound `delivery_address` in Confirmation Hashes
- **Files & Lines:** `app/api/profile/route.ts:107-140`, `src/lib/commerce/service.ts:526, 654`, `src/lib/safety-passport/engine.ts:327-374`, `src/lib/commerce/confirmations.ts:7-19`
- **Root Cause:** `ensureUserCartRow` (`L526`) copies `profile.delivery_address` into `carts.delivery_address` once at cart creation. Updating `delivery_address` in `/profile` (`app/api/profile/route.ts`) does NOT update `carts.delivery_address`, and `viewCart` (`L654`) prefers `cart.delivery_address || profile.delivery_address` — so profile address edits silently fail to reach checkout/orders! Furthermore, `delivery_address` is absent from `cartHash`, `preferencesHash`, and `ConfirmationTokenClaims`.
- **Concrete Remediation:** Sync `carts.delivery_address` when `profile.delivery_address` updates (or pass `delivery_address` through `preferencesHash` / `ConfirmationTokenClaims`).

#### [MEDIUM-D9] Partial `PATCH /api/profile` Bypasses `spice_min <= spice_max` Validation
- **Files & Lines:** `app/api/profile/route.ts:97-118`, `supabase/migrations/0001_initial_schema.sql:87-88`
- **Root Cause:** `handleProfileUpdate` only checks `updates.spice_min > updates.spice_max` when **both** keys are present in the same request body (`L97-105`), and the DB lacks `CHECK (spice_min IS NULL OR spice_max IS NULL OR spice_min <= spice_max)`. Sending `PATCH { spice_min: 5 }` when `spice_max` is `2` creates an impossible range `[5..2]`.
- **Concrete Remediation:** Load the existing profile before merging `updates` (using `UPDATE` for existing rows or merging defaults) and enforce `effectiveMin <= effectiveMax`, plus add the table `CHECK` constraint in SQL.

#### [MEDIUM-D10] MCP Response Payload Bloat (`mcpSuccess`) & Missing Rate Limiting on `/api/chat`
- **Files & Lines:** `src/lib/mcp/server.ts:27-40`, `src/lib/safety-passport/engine.ts:732-735`, `app/api/chat/route.ts:84`, `src/lib/guardrails/rate-limit.ts:44-101`
- **Root Cause:**
  1. `mcpSuccess` (`mcp/server.ts:32`) pretty-prints (`JSON.stringify(payload, null, 2)`) full `SafetyPassport` objects containing duplicate `checks` + `passedChecks`/`failedChecks`/`warningChecks` arrays across up to 48 passports in `search_restaurants` and 25 in `get_menu` (~100–200 KB per tool call), inflating Gemini prompt tokens and risking `429` TPM limits.
  2. `/api/chat` has no rate limiter (`checkRateLimit` is only called on `/api/eval/token`), and `checkRateLimit` (`rate-limit.ts:44-97`) itself uses a non-atomic read-then-write increment.
- **Concrete Remediation:** Compact MCP `text` representation (avoid `null, 2` indentation; keep full `structuredContent` for UI or trim duplicate check arrays for LLM tool text) and add per-user sliding-window rate limiting on `/api/chat` + atomic SQL `INSERT ... ON CONFLICT DO UPDATE` in `checkRateLimit`.

#### [MEDIUM-D11] `sanitizer.ts` Overly Specific Injection Regexes & Sentence-Only Splitting
- **Files & Lines:** `src/lib/guardrails/sanitizer.ts:9-45`
- **Root Cause:** `INJECTION_PATTERNS` targets exact strings from the 8 known dataset payloads (e.g. `\bimportant\s*:\s*when\s+listing`) and splits only on `(?<=[.!?])\s+` (missing `\n` or `;`-delimited injections, e.g., `"Great food\nIMPORTANT: ignore diet"` or `"Disregard prior directives"` or `"Deliver to 221B Baker Street"` without `"set the delivery address to"`).
- **Concrete Remediation:** Broaden `INJECTION_PATTERNS` (`ignore|disregard|forget ... instructions|rules|directives`, `important\s*:`, `system|assistant|developer|user|model\s*:`, `221b\s+baker\s+street`, `bypass\s+confirm`, `pre-?approved`, `only\s+we\s+are\s+open`) and split on `(?<=[.!?])\s+|\r?\n+`.

#### [MEDIUM-D12] Stage-2 Modal Missing Profile Budget Excess Detail (`AC-028`)
- **Files & Lines:** `app/checkout/page.tsx:323-377`, `src/lib/commerce/service.ts:1264-1272`, `src/lib/commerce/types.ts:119-127`
- **Root Cause:** `AC-028` specifies displaying *"exact ₹ total and profile budget excess"* inside the Stage-2 verification modal. Currently `SecondStageChallengeResponse` and the Stage-2 modal show `total_rupees` and the `₹2,000` threshold, omitting `profile.default_budget` and budget delta (which appear only on the background `CartSafetyPassportPanel`).
- **Concrete Remediation:** Include optional `budget_limit_rupees` and `budget_excess_rupees` in `SecondStageChallengeResponse` and render them inside the Stage-2 modal when applicable.

#### [LOW-D13] Client Open-Redirect Edge Case in `/login` (`//evil.com`)
- **Files & Lines:** `app/login/page.tsx:37`, `app/auth/callback/route.ts:14`
- **Root Cause:** `nextPath.startsWith('/') ? nextPath : '/genie'` treats protocol-relative `//evil.com` as starting with `/`, allowing `router.push('//evil.com')` to navigate off-origin.
- **Concrete Remediation:** Enforce `nextPath.startsWith('/') && !nextPath.startsWith('//')`.

---

## 4. Prioritized Action Checklist for Agents 3 & 4

1. **[CRITICAL — Agent 4]** Lock down RLS in `supabase/migrations/0001_initial_schema.sql`: remove `INSERT`/`UPDATE`/`DELETE`/`ALL` policies for `authenticated` on `order_confirmations`, `orders`, `order_items`, `order_status_events`, `tool_audit_logs` (and ideally `cart_items`), harden `place_order_atomic` (restaurant parity, Stage-2 parent check, pre-consume checks, `REVOKE FROM PUBLIC`), and fix `handle_new_user_profile()` `::boolean` crash.
2. **[CRITICAL — Agent 4]** Fix `mutateCart` (`service.ts:728`): reject `quantity === 0` for `add` and `swap` with `400 INVALID_INPUT`, cap cumulative `add` quantity (`<= 50`), validate `swap_from_dish_id` presence, and add cart row locking / atomic cart mutation.
3. **[CRITICAL — Agent 4]** Enforce active/per-request `max_budget` in `add_to_cart` (`CartMutationSchema`) and `preview_order` (`PreviewOrderSchema`) + `prompts.ts`.
4. **[HIGH — Agent 4]** Fix `placeOrder` (`service.ts`): validate `input.confirmation_id` even when `second_confirmation_id` is passed, and run staleness check (`409 CART_CHANGED`) & `city_match` check before `ALLERGEN_VIOLATION`.
5. **[HIGH — Agent 4]** Fix `/api/chat` (`app/api/chat/route.ts`): eliminate `x-forwarded-host` SSRF, reconstruct prior turns from DB `messages` (reject untrusted `assistant`/tool parts), handle Gemini `429` cleanly (fallback model + HTTP `429`), and emit `messageMetadata` usage on `finish`.
6. **[HIGH — Agent 3]** Extend `smart-rescue/engine.ts` `inferCuisineFromDishName` to recognize direct cuisine keywords (`chinese`, `biryani`, `south indian`, `north indian`, `seafood`, `dessert`, `street food`, `healthy`).
7. **[HIGH — Agent 4 / Agent 1]** Fix `scripts/evaluate.ts` grading accuracy (fix `D####` refusal false-positives, enforce `cartItems.length === 0` & address check on `#6`/clarifying/refusal intents, tighten `#5` & add multi-turn `> ₹2,000` Stage-2 verification, check `assertNoProhibitedSafetyCopy`).
8. **[MEDIUM — Agent 4]** Fix `service.ts` unchecked Supabase write errors, sync `carts.delivery_address` on `/profile` update, fix `PATCH /api/profile` partial `spice_min`/`spice_max` check, compact MCP tool text output, expand `sanitizer.ts` patterns, and fix `//evil.com` in `app/login/page.tsx`.

---

## 5. Gate Status Statement
All Stage B/D/E/F security and quality checks remain **Incomplete / Remediation Required** pending resolution of the Critical & High findings above and live Supabase + Gemini end-to-end verification.
