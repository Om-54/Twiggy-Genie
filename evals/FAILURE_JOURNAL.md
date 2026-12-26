# Twiggy Genie — Evaluation Failure Journal & Resolved Pre-Production Issues

## Latest Run Status (`40/40` Hosted Supabase + Live Gemini)

**No failures observed in the latest 40-intent evaluation run** (`2026-12-26T04:46:02.985Z`, `evals/REPORT.md`):
- **40/40** intents passed (`100%` task success rate, `0` diet/allergen/budget violations, `100%` confirmation compliance).
- Multi-turn **`> ₹2,000` Stage-2 verification** passed (`ORD-2F8488AE`, ₹2,058).

---

## Genuine Issues Discovered & Fixed During Pilot & Live Integration

### 1. Pilot Issue — Non-Culinary Meal/Diet Descriptors Causing False Smart Rescue (`Intents #2 & #7`)
- **Symptom:** In the first live Gemini pilot run, Intent #7 (`"a vegetarian dinner without dairy under 350"`, Bengaluru) and Intent #2 (`"get me a light jain lunch"`, Mumbai) triggered Smart Rescue saying `"No exact dinner restaurants"` / `"No Jain restaurants"` even though Bengaluru had **169** compatible veg dairy-free dishes under ₹350.
- **Root Cause:** Gemini supplied `"Dinner"` / `"Jain"` as `search_restaurants.cuisine` or `"light lunch"` as `query`. `searchRestaurantsAndDishes()` treated unmapped cuisine strings as strict `restaurant.cuisine` equality checks.
- **Fix Implemented:**
  - Updated `searchRestaurantsAndDishes()` in `src/lib/commerce/service.ts` to normalize non-culinary meal/diet words (`breakfast`, `lunch`, `dinner`, `veg`, `jain`) without ignoring real absent cuisines (e.g., `Biryani` in Pune) or literal entity traps (`"Spice House 7"`, `"prawn curry"`).
  - Updated `search_restaurants` schema descriptions (`src/lib/mcp/server.ts`) and system instructions (`src/lib/agent/prompts.ts`) with the exact 8 dataset cuisines.
  - Added regression test in `tests/unit/local-preview.test.ts`.
- **Retest Evidence:** Re-running Intents #2 and #7 immediately returned exact verified dataset matches (`Millet Khichdi` / `Masala Dosa`), and all `40/40` subsequent hosted runs passed.

### 2. Pilot Issue — Excessive Input Token Consumption on Broad Discovery (`Intent #4`)
- **Symptom:** Broad search (`"something nice"`, Delhi) returned 48 duplicated `SafetyPassport` objects inside `search_restaurants`, spiking single-turn input usage to **`58,107` tokens**.
- **Root Cause:** `compactMcpTextValue()` in `src/lib/mcp/server.ts` only stripped `checks`, leaving nested `sampleCompatibleDishes` passport clones, `hashes`, `assumption`, `passedChecks`, and repeated `disclaimer` strings in LLM tool text.
- **Fix Implemented:** Extended `compactMcpTextValue()` to condense `sampleCompatibleDishes` and omit verbose internal/duplicate keys from MCP `content[0].text` while preserving `structuredContent` 100% intact for UI cards and typed MCP clients.
- **Retest Evidence:** Intent #4 dropped from `58,107` tokens to `9,867` tokens (**~83% reduction**), keeping all `40/40` sequential runs within free-tier rate limits with `0` `429` failures.

### 3. Live Supabase Integration Issue — PostgreSQL `42501` Schema & Table Grants
- **Symptom:** Seeding against newly provisioned Supabase PostgreSQL initially failed with `42501 permission denied for table restaurants` for both `service_role` and `anon`.
- **Root Cause:** SQL Editor migrations without explicit `GRANT` statements left `public` schema tables ungranted for API roles.
- **Fix Implemented:** Added `supabase/migrations/0002_grants.sql` granting `ALL` to `service_role`, `SELECT` on catalog tables to `anon`, and strictly `SELECT`-only on protected commerce/confirmation/order tables to `authenticated` (blocking direct PostgREST mutation tampering).

### 4. Live Browser Issue — Prefetch Redirect Cache Loop Across Auth Transitions (`/signup -> 307 /login`)
- **Symptom:** First hosted browser Playwright run signed up successfully (setting session cookie and returning `200` on `PUT /api/profile`), yet `router.push('/genie')` bounced back to `/login?next=%2Fgenie`.
- **Root Cause:** `<AppHeader>` prefetched `/genie` while unauthenticated, causing Next.js Client Router to cache `307 /genie -> /login?next=%2Fgenie`.
- **Fix Implemented:** Disabled premature prefetching on auth-gated header links (`components/nav/AppHeader.tsx`), added `Cache-Control: private, no-store` on middleware auth redirects (`proxy.ts`), and switched post-auth transitions (`app/signup/page.tsx`, `app/login/page.tsx`, `AppHeader.tsx`) to full URL navigation (`new URL(..., window.location.origin).href`). Verified passing in `tests/e2e/hosted-live.spec.ts`.
