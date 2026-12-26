# Twiggy Genie — UX & Simulated Customer Audit

**Audit Methodology:**  
1. Visual baseline inspection of 16 Playwright desktop (`1440x900`) and mobile (`390x844`) captures saved in `docs/design-review/before/`.  
2. Independent simulated first-time customer browser testing (`Agent 4 — Independent Human Experience Reviewer`) performed against live `http://localhost:3000` (with zero prior inspection of source code), creating a real account (`Ananya Rao`, Pune, Veg, Peanut allergy, ₹400 budget) and completing browsing, Genie chat, Smart Rescue, cart edits, checkout (> ₹2,000), tracking, cancellation, and mobile viewport flows.  

*(Disclosure: Testing was conducted by a simulated browser agent acting in a customer persona, not human research participants.)*

---

## Prioritized Findings & Fixes Tracking

### P0 — Critical Functional & Trust Issues

| ID | Screen / Route | Problem Observed | Reproduction & Impact | Planned Resolution |
|---|---|---|---|---|
| **P0-1** | `/genie` | Genie's text response and clickable dish cards below it did not consistently match (`Kadai Paneer ₹231` vs `Pav Bhaji ₹114`). On baseline capture `08-genie-cards.png`, searching `"Find spicy vegetarian food under ₹400 without peanuts"` falsely triggered Smart Rescue (`+₹0 • +0 min`) because `'spicy'` wasn't treated as a descriptor in `query` filtering. | 1) Prompt `"Find spicy vegetarian food under ₹300..."` -> text mentions dishes `topMatchingDishes` didn't surface first. 2) `query="spicy"` returned 0 text matches -> ran Smart Rescue showing 98 valid dishes with `+₹0 • +0 min`. | Normalize spice/descriptor keywords (`spicy`, `mild`, `hot`, etc.) out of strict dish-name substring matching when appropriate, extract clickable cards from both `search_restaurants` and `get_menu`, deduplicate by `dish.id`, and prioritize dishes explicitly mentioned in Genie's text. |
| **P0-2** | `/genie`, `/restaurants/[id]` | Asking for `"Jain food under ₹100 within 10 minutes"` triggered Smart Rescue with `veg` constraint only, allowing non-Jain `Pav Bhaji (Special)` (`jainFriendly: false`) inside Smart Rescue cards despite `"Hard Constraints Locked"`. Additionally, adding from a 2nd restaurant threw `409 Conflict` with no guided replacement prompt. | Prompt `"Find Jain food under ₹100..."` as a `veg` user -> Smart Rescue evaluated under `veg` instead of tightening to `jain`. Cross-restaurant click on `/restaurants/R017` failed cleanly on backend (`409`) without opening a confirmation sheet. | When `jainOnly` or `"jain"` query is present, tighten `constraintProfile.diet = 'jain'` before `runSmartRescue`. Add clear **Switch Kitchen / Replace Cart?** recovery banners & sheets whenever HTTP `409 CART_CHANGED` occurs in `/restaurants`, `/restaurants/[id]`, or `/genie`. |
| **P0-3** | `/cart`, `/checkout` | Budget overrides (`approve_budget_override: true`) repeatedly failed with HTTP `422` on every subsequent `+` click and again at `/checkout`, because `resolveMinBudget(profile.default_budget, cart.active_budget_rupees)` always took the smaller default budget even after explicit override! Plus `/cart` locked all controls ~4s per roundtrip. | Profile budget ₹450 -> add ₹272 -> `+` qty 2 hits `422` -> click `Approve Budget Increase` -> `+` qty 3 hits `422` again -> `/checkout` preview hits `422` again. | Respect an explicitly approved active-cart budget (`active_budget_rupees`) across remaining mutations and preview on that cart unless cart is emptied/reset or a new lower explicit constraint is set — while keeping automatic backend `422` enforcement whenever budget override was *not* explicitly approved! Parallelize DB lookups in `service.ts` to eliminate multi-second lockups. |

---

### P1 — High Severity UX, Copy & Safety Clarity Issues

| ID | Screen / Route | Problem Observed | Reproduction & Impact | Planned Resolution |
|---|---|---|---|---|
| **P1-1** | All Customer Screens | Heavy engineering & competition jargon across landing, explorer, auth, cart, checkout, and tracking (`PostgreSQL RLS`, `Haversine ETA`, `Pareto nondominated frontier`, `HMAC tokens`, `Streamable HTTP MCP server`). **`01-landing.png` has no food photography, no city picker bar, and no search box.** **`13-order-tracking.png` dumps raw JSON** under Safety Passport Snapshot. | Everyday users feel like they are inspecting an internal developer console rather than a culinary platform. | Rewrite customer-facing headlines and badges into crisp culinary language, keep clear simulated-order notices, add instant hero city + food discovery/search entry + photography on `/`, replace raw JSON snapshot on `/orders/[id]` with the visual Safety Matrix card (with an optional `"Developer JSON Receipt"` toggle). |
| **P1-2** | `/restaurants/[id]`, `/genie`, `SmartRescuePanel` | 1) Non-veg dishes showed `FAIL · No listed allergen match` in collapsed pills (confusing!) AND rendered an active orange **`+ Add`** button even though unsafe/blocked. 2) `Safety Passport` dropdown pill clipped and overflowed inside crowded 3-col cards in `/genie` (`08`, `09`). | 1) Open `/restaurants/R049` as `veg`: `Butter Chicken` shows orange `+ Add` alongside `FAIL`. 2) Open `/genie` cards at `1440px`: chat center column (~620px) still triggers `xl:grid-cols-3`, squishing badges. | Render official Indian FSSAI **Veg (circle-in-square)** and **Non-Veg (triangle-in-square)** symbols beside every dish title; fix collapsed badge summary to state explicit block reason (`Excluded by Veg Diet`, `Contains Peanut`, `Kitchen Closed`); replace orange `+ Add` with disabled/subtle indicator for blocked dishes. Use responsive single-column or horizontal scroll cards inside `/genie` chat bubbles so pills never clip. |
| **P1-3** | `/genie` | 1) Raw markdown asterisks (`**Kadai Paneer**`, `*Price:*`) printed unformatted. 2) `<Button>` nested inside `<Link>` (`Review & Confirm`) is invalid HTML. 3) 8 giant stacked prompt chips pushed the `"Message Twiggy Genie"` input box offscreen below the fold on both `1440x900` and `390x844` (`07`, `15`). 4) Sidebars scrolled away on desktop and navigation lost active thread selection. | Open `/genie` on desktop or mobile -> chat input isn't visible initially without scrolling; scroll down on desktop -> left Profile & right Cart vanish; switch tabs and return -> thread shows empty. | Add safe React inline markdown formatting (`**bold**`, clean bullets, zero `dangerouslySetInnerHTML`); replace nested `<Link><Button>` with styled `<Link>`; lock `/genie` into a clean fixed-height workspace shell (`h-[calc(100dvh-64px)]`) with sticky sidebars, pinned always-visible bottom composer, compact quick-start chips, and active thread persistence (`?c=<id>` + `sessionStorage`). |
| **P1-4** | `/`, `/restaurants`, `/checkout`, Navigation | Flash of `"Sign in / Get Started"` on protected pages before auth resolves; `/restaurants` rendered blank container with zero skeleton while fetching; `/profile` and `/genie` lacked clear culinary speed & step feedback (`25–35s` stalls felt unresponsive). | Navigate to `/checkout` while logged in (`Sign in` flashes); load `/restaurants` (blank box); ask Genie (single static waiting line). | Hydrate nav auth gracefully (`skeleton` pill during auth load, never flash logged-out CTAs on protected pages); add animated skeleton cards on `/restaurants` and `/restaurants/[id]`; surface live semantic tool progress pills (`"Finding restaurants near you"`, `"Checking dietary & allergen rules"`, `"Comparing delivery times"`). |

---

### P2 — Medium Severity Polish, Mobile Usability & Pricing Clarity

| ID | Screen / Route | Problem Observed | Plan |
|---|---|---|---|
| **P2-1** | `/cart` (`390x844`), Checkout | 1) Duplicate `"Review & Preview Order"` CTAs stacked on `/cart`. 2) Quantity `-` / `+` buttons (`30x30px`) and `Remove` icon (`28x28px`) below `44x44px` minimum mobile touch target. 3) No undo safety net after clicking delete or decrementing `1 -> 0`. | Consolidate to one primary sticky Cart Summary CTA, increase mobile touch targets to `>= 44x44px`, add optimistic swipe/click removal with a **4-second `#20251F` + `#F3B64C` Undo Toast**, and add a mobile sticky floating Cart Bar across browsing views. |
| **P2-2** | `/restaurants`, Mobile Drawer (`390x844`), `/orders` | 1) Mobile filter box takes ~700px pushing all restaurants below the fold. 2) Mobile hamburger menu wraps raw email in `Sign out (...)`; top header shows truncated email instead of customer display name (`Ananya Rao`). 3) `/orders` showed raw enum `OUT_FOR_DELIVERY` and restaurant cards showed unlabelled prices (`₹184 • 46 min`). | Collapse advanced filters behind a compact mobile `"Filters"` toggle pill; display user display name (`Ananya Rao`) in header/menu cleanly; format statuses humanly (`Out for Delivery`); label price context clearly (`Sample dish ₹184 • 46 min`). |

---

### P3 — Minor Visual & Semantic Refinements

- **P3-1 (`/profile`):** Remove redundant duplicate allergen chip row below the selector; convert lowercase codes (`tree_nut`) to readable chips (`Tree Nuts`) while keeping canonical values intact for backend APIs.
- **P3-2 (`/genie` mobile `390x844`):** Shorten placeholder cleanly so it doesn't slice mid-word on 360px/390px viewports (`Ask Genie (e.g. spicy veg <₹300)...`), and keep mobile top subheader single-row.
- **P3-3 (Accessibility & Semantics):** Ensure every page including `/genie` uses a semantic `<main>` landmark, full keyboard navigation + focus rings, and `prefers-reduced-motion` compliance on all animations and gestures.


---

## Post-Redesign Verification Outcomes (Verified Against `http://localhost:3000`)

### 1. Quantitative Accessibility, Reduced-Motion & Performance Audit (`axe-core` + Chromium)
- **WCAG 2.1 AA Compliance:** Fixed `#E85D2A` interactive contrast (`3.28:1`) to `#C44517` (`>= 5.0:1`), replaced `/75` opacity muted labels with `#555952`, and updated dark-forest gold accent text on `/login` (`#FDE8B0` on `#153527`/`#37604e`). Subsequent Chromium `axe-core` run reported **0 WCAG 2.0/2.1 A & AA violations across all 11 tested views** (`/`, `/login`, `/signup`, `/ (390x844 Mobile)`, `/restaurants`, `/restaurants/R001`, `/genie`, `/cart`, `/checkout`, `/orders`, `/profile`).
- **Reduced Motion:** `prefers-reduced-motion: reduce` verified in Chromium (`hasVideo: true`, `videoPaused: true`).
- **Web Vitals & Layout Integrity:** `0px` horizontal overflow across every view; Landing CLS `0` (max CLS `0.0652` on `/genie`); Landing LCP `332ms` desktop / `84ms` mobile; Menu R001 LCP `1236ms`; `/api/chat` stream finished in `7,119ms` with `543ms` post-finish persistence close overhead (down from `>15s` prior).

### 2. Simulated First-Time Customer Re-Verification (`Agent 4` — Post-Redesign)
*(Simulated browser persona `Aarav Reviewer`, Pune, Veg, Peanuts, ₹500 budget — not a human research participant.)*
- **P0-1 (`/genie` spicy veg without peanuts):** **RESOLVED.** Returned 4 spicy vegetarian dishes under ₹400 without triggering Smart Rescue; tool trace expanded cleanly.
- **P0-2 (`Jain <₹100 in 10m` & `409 CART_CHANGED`):** **RESOLVED.** Smart Rescue preserved Jain + no-peanuts hard constraints, displayed exact `+₹` and `+m` deltas with explicit `Add with Confirmation • ₹...`, and cross-restaurant conflict (`R017` vs `R047`) cleanly opened the **Replace Cart** confirmation modal. *(Post-walkthrough fix: suppressed redundant raw `409` error notice behind the modal in `restaurants/[id]/page.tsx` and `genie/page.tsx`.)*
- **P0-3 (Cart budget override & steppers):** **RESOLVED.** `+`/`-` steppers, HTTP `422` backend cap at ₹500, and `4.2s` **Undo Toast** restore worked as designed.
- **P1-1..P1-4, P2-1..P2-2, P3-1..P3-3:** Verified resolved (`100dvh` desktop `/genie` with pinned composer, `>=44x44` touch targets, `0px` mobile overflow at `390x844`, human safety breakdown on `/orders/[id]`, live `Simulate Next Stage`).
- **Remaining Minor Polish Notes:** Brief auth skeleton before session hydration completes after full page loads; `/cart` steppers wait cleanly (~2.2s) for full server safety revalidation; interactive Smart Rescue action cards render during the live conversation turn while persisted history displays message text and expanded MCP tool trace accordions.
