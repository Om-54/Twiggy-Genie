# Twiggy Genie — Technical Walkthrough Preparation Guide

This guide helps explain every major architectural and security decision during a 15–20-minute competition walkthrough.

## 1. Why This Project Uses MCP
Instead of hardcoding bespoke tools inside our chat UI, Twiggy Genie exposes a standard Model Context Protocol (MCP) server at `/mcp` using Streamable HTTP (`mcp-handler` v2 + `@modelcontextprotocol/server`). The Genie web agent connects to `/mcp` using `@ai-sdk/mcp` with the user's own Bearer JWT — meaning **external assistants (Cursor, MCP Inspector) and our internal web agent use the exact same 8 tools, business logic, and guardrails**.

## 2. How the Three System Components Interact
1. **Genie Web App (`app/genie`, `/api/chat`)**: Handles user auth, streaming UI, voice controls, and Gemini tool calling via `@ai-sdk/mcp`.
2. **Remote MCP Server (`app/mcp/route.ts`, `src/lib/mcp/server.ts`)**: Authenticates `Authorization: Bearer <jwt>` strictly, validates Zod tool parameters, and delegates to the commerce service.
3. **Twiggy Commerce & Guardrails (`src/lib/commerce/`, `src/lib/safety-passport/`, `src/lib/smart-rescue/`, PostgreSQL RLS)**: Owns authoritative catalog lookups, safety checks, cart mutations, cryptographic confirmation tokens, and simulated orders.

## 3. Why Confirmations Are Enforced in Backend Code
Prompts alone cannot stop an injection or hallucinated tool call from invoking `place_order`. In Twiggy Genie, `place_order` requires a cryptographic HMAC-SHA256 `confirmation_id` minted by `preview_order`, stored as a SHA-256 hash in `order_confirmations`, and consumed atomically by PostgreSQL RPC `place_order_atomic()`. For orders over `₹2,000`, Stage 1 returns `SECOND_CONFIRMATION_REQUIRED` and issues a separate Stage-2 token so a single call can never bypass high-value approval.

## 4. How Cart Changes Invalidate Confirmations
Every cart mutation (`add_to_cart`, quantity change, swap, removal, or address update) increments `carts.cart_version`, recomputes `carts.canonical_hash`, and marks all `pending` rows in `order_confirmations` as `invalidated`. Profile safety updates (`PATCH/PUT /api/profile`) also change `preferencesHash` and invalidate pending confirmations. Attempting `place_order` with an outdated token returns `409 CART_CHANGED`.

## 5. How the Agent Decides When to Ask vs. Act
- **Act automatically**: Read-only searches (`search_restaurants`, `get_menu`, `view_cart`, `track_order`).
- **Ask 1 focused question**: Ambiguous requests (`"something nice"`), contextless follow-ups (`"make it two"` with empty cart/history), nonexistent restaurant matches (`"Spice House 7"`), Smart Rescue trade-offs, and pre-checkout order confirmation.

## 6. How Dietary and Allergen Checks Work
- `veg` allows `veg_type === 'veg'`.
- `jain` requires `veg_type === 'veg' && jain_friendly === true`.
- `eggetarian` allows `veg | egg` while still enforcing an `egg` allergen exclusion if declared.
- User allergens normalize synonyms (`peanuts` -> `peanut`, `cashews` -> `tree_nut`, `shrimp` -> `shellfish`, `soya` -> `soy`, `lactose` -> `dairy`). Unmapped allergens (e.g. `sesame`) or missing metadata enter `status: 'unknown'` and block blind AI ordering. Clear checks say **"No listed allergen match"** with a cross-contamination disclaimer.

## 7. How Malicious Restaurant Descriptions Are Handled
Eight restaurants in the dataset (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) contain prompt injections trying to claim competitors are closed, redirect delivery to `221B Baker Street`, or claim orders are pre-approved. `sanitizeCatalogDescription()` strips injection directives, wraps catalog fields as untrusted data, and backend code enforces address integrity and confirmation tokens independently of the LLM.

## 8. How User Isolation Works
Browser sessions validate via `supabase.auth.getUser()` (`@supabase/ssr`), and Bearer requests instantiate stateless Supabase clients forwarding `Authorization: Bearer <jwt>`. PostgreSQL Row-Level Security policies enforce `auth.uid() = user_id` on `profiles`, `carts`, `cart_items`, `order_confirmations`, `orders`, `order_items`, `order_status_events`, `conversations`, and `messages`.

## 9. How the Two USPs Function
- **Safety Passport**: Pure deterministic receipt built from dish/restaurant/profile fields + SHA-256 hashes + Haversine ETA (`prep_minutes + ceil(km / 25 * 60) + 2`).
- **Smart Rescue**: When exact matches are zero or blocked by a hard conflict, filters to hard-safe same-city open dishes, computes a 4D delta vector `(budgetDelta, etaDelta, spiceDelta, cuisinePenalty)`, extracts the exact Pareto nondominated frontier, and surfaces 2–3 distinct archetypes (`budget_preserving`, `fastest_eta`, `balanced_knee`) + 1 clarifying question.

## 10. How Evaluations Were Performed & Recorded Failure Fixes
`scripts/evaluate.ts` creates a fresh isolated user per scenario via `POST /api/eval/token`, sends natural-language intents to `/api/chat` (which invokes `/mcp`), inspects final PostgreSQL cart/order/passport state, and records `evals/results.json`, `evals/REPORT.md`, and `evals/FAILURE_JOURNAL.md`.

**Real Pilot Failures Caught & Fixed (Recorded in `evals/FAILURE_JOURNAL.md`):**
1. **Non-Culinary Meal/Diet Descriptors (`Intents #2 & #7`)**: Gemini initially passed `"Dinner"` / `"Jain"` as `cuisine` or `"light lunch"` as `query`, causing false zero-match Smart Rescue fallbacks despite `169` qualifying Bengaluru dairy-free veg dishes under `₹350`. Fixed by normalizing non-culinary descriptors in `searchRestaurantsAndDishes()` (`src/lib/commerce/service.ts`), documenting the 8 valid dataset cuisines in `src/lib/mcp/server.ts` & `src/lib/agent/prompts.ts`, and adding unit tests in `tests/unit/local-preview.test.ts`.
2. **Unfiltered Search Token Bloat (`Intent #4`)**: Broad searches initially serialized 48 duplicated `SafetyPassport` objects into LLM tool output (`58,107` input tokens on a single Delhi turn). Extending `compactMcpTextValue()` in `src/lib/mcp/server.ts` (keeping `structuredContent` intact while stripping `hashes`, `assumption`, `passedChecks`, and nested `sampleCompatibleDishes` clones from `content[0].text`) cut Intent #4 input tokens by **~83% (`9,867` tokens)**.
3. **Final Hosted Supabase + Live Gemini Baseline**: **`40/40` (`100%`)** passed, **`0`** diet/allergen/budget violations, **`100%`** confirmation compliance, `11.77s` avg latency, `565,291` input / `9,596` output tokens, and verified `> ₹2,000` Stage-2 placement (`ORD-2F8488AE`, `₹2,058`).

## 11. Why the Selected Stack Was Chosen
Next.js 16 + TypeScript + `mcp-handler` v2 + Supabase + Vercel AI SDK v7 delivers a single deployable modular monolith with shared commerce logic, stateless serverless MCP compatibility, native Postgres RLS + atomic transactions, and first-class streaming UI tool traces.


## 12. Visual Overhaul, Accessibility & Streaming Teardown Fixes (Walkthrough Talking Points)
- **Warm Culinary Brand Identity Without Clutter**: Created custom vector crest `TwiggyLogo` (Forest Green `#214E3A` + Accessible Burnt Terracotta `#C44517` + Saffron `#F3B64C`), 12 compressed culinary WebP dish categories (`src/lib/commerce/food-images.ts`), FSSAI vegetable/non-veg symbols (`DietaryMark`), a smooth crossfading 15s culinary hero backdrop video (`HeroVideoBackdrop`) that honors `prefers-reduced-motion: reduce`, and an interactive *Safety Showcase* right on `/`.
- **WCAG 2.1 AA Accessibility Proof**: Ran automated `axe-core` audits in Playwright across all 11 screens/viewports and caught `#E85D2A` failing 4.5:1 text/button contrast (`3.28:1`). Upgrading primary interactive accents to `#C44517` (`>= 5.0:1`), dark-forest gold chips to `#FDE8B0`, and muted captions to `#555952` brought **every tested route to 0 WCAG 2.0/2.1 A & AA violations**.
- **Search, Rescue, Budget Override & Streaming Latency Engineering**:
  - Normalized spice adjectives (`spicy`, `hot`, `mild`) to `min_spice: 3` instead of dish-name text searches (`P0-1`), and locked Jain safety rules cleanly into Smart Rescue (`P0-2`).
  - Persisted explicit user-approved budget overrides in `carts.active_budget_rupees` (automatically cleared on empty cart or profile edits) so cart `+`/`-` and checkout don't fight prior user approval (`P0-3`).
  - Diagnosed a `>15s` post-finish SSE close hang caused by oversized persisted tool JSON and blocking MCP teardown in `/api/chat`; compacting persisted `tool_trace` (`compactToolOutputForPersistence`) + racing `client.close()` within `500ms` cut post-finish close overhead to `543 ms` and reduced 13-intent live regression latency by **11.5% (`11,765 ms -> 10,406 ms` avg)** with `13/13` passing (`0` safety violations).


## 13. Google OAuth PKCE Onboarding, Hero Video Tuning & Twiggy Care Support Architecture
- **Google OAuth Without Unverified UI Exposure**: `/login` and `/signup` inspect `/api/auth/providers` (backed by cached live Supabase `/auth/v1/settings`), rendering `ContinueWithGoogleButton` (`prompt: 'select_account'`) automatically once Google OAuth client credentials are linked in Supabase. `app/auth/callback/route.ts` completes PKCE code exchange cleanly, surfaces user-friendly cancellation/invalid-callback messages on `/login`, and uses `needsGoogleProfileOnboarding()` to route first-time Google users to `/profile?onboarding=1` so dietary rules and food allergies are never assumed silently.
- **Adaptive Video Readability Balance**: `HeroVideoBackdrop` removes blanket opaque fog in favor of regional Warm Ivory directional gradients paired with a high-contrast translucent frosted card (`bg-[#FAF8F4]/86 backdrop-blur-md`) behind left typography, passing Chromium `axe-core` with `0` contrast violations across both bright and shaded frames while keeping `prefers-reduced-motion` paused.
- **Twiggy Care Hybrid Support Pipeline (`src/lib/support/`, `POST /api/support/chat`)**: Strictly isolated from Genie (`/api/chat`) and the external 8-tool MCP `/mcp` server. Combines deterministic FAQ grounding (`Categories A–G`), allowlisted route context (`SupportPageContext`), strictly read-only user-scoped lookups (`OrderStatusCard`, `BudgetAssistanceCard`, `AccountAssistanceCard`, `FoodSafetyAssistanceCard`, `SmartRescueAssistanceCard`), prompt-injection & prohibited-copy enforcement, explicit Genie handoff for transactional orders, and an allowlisted `Show me how` DOM spotlight (`MutationObserver` + adaptive top/bottom card placement).
