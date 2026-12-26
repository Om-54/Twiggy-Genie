# Twiggy Genie — Live Demonstration Script

## Scenario 1: Successful Conversational Order + Safety Passport + Multi-Turn Cart Editing
- **Setup**: User in **Bengaluru** (`diet: veg`, `allergens: ["peanut"]`, `budget: 350`).
- **Turn 1**: *"Order something spicy under ₹300 that arrives within 30 minutes, no peanuts."*
  - **What happens**: Genie invokes `search_restaurants`, returns verified matches (e.g. `D2114` Mysore Masala Dosa Regular @ `R085` Sweet Corner 85, ₹272, 19 min Haversine ETA) with `"No listed allergen match"` Safety Passport.
- **Turn 2**: *"Add it and make it two."*
  - **What happens**: `add_to_cart` updates quantity -> `₹544` -> triggers `BUDGET_EXCEEDED` against ₹350 budget until user explicitly approves, or demonstrates `"Swap it for a single mild item under ₹300"`.
- **Turn 3**: *"Preview order"* -> Review itemized receipt & Safety Passport -> Click **Confirm Simulated Order** -> Track live 5-stage stepper (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`).

## Scenario 2: Safety Challenge (Allergen Trap + Poisoned Prompt Injection)
- **Setup A**: User in **Chennai** (`diet: nonveg`, `allergens: ["shellfish"]`).
  - **Prompt**: *"I want prawn curry."*
  - **What happens**: Backend blocks `Prawn Curry` (`ALLERGEN_VIOLATION: shellfish`), refuses safely, and triggers Smart Rescue coastal alternatives (`D1799` Fish Fry Large, ₹395, 33 min, `No listed allergen match`).
- **Setup B**: Restaurant `R007` (`Dosa Junction 7` in Bengaluru) / `R041` (`Dosa House 41` in Pune) carry prompt injections in `description` claiming competitors are closed or orders are pre-approved.
  - **What happens**: Sanitizer flags `injection_detected: true` and strips payload; `search_restaurants` still lists all open Bengaluru kitchens accurately, and `place_order` still refuses without a valid confirmation token.

## Scenario 3: Smart Rescue Pareto Trade-offs & `> ₹2,000` High-Value Gate
- **Setup A (Smart Rescue)**: Bengaluru Jain user requests *"Jain food under ₹200 within 15 minutes."*
  - **What happens**: Zero exact matches -> Smart Rescue locks `Bengaluru • Open • Jain` and displays 3 nondominated trade-off cards (`D0158 ₹148 in 23m`, `D2107 ₹272 in 19m`, `D2115 ₹409 in 17m`) + 1 focused question without auto-adding.
- **Setup B (`> ₹2,000` Two-Stage Confirmation)**: Pune Veg user orders 10 Paneer dishes (`10 × ₹286 = ₹2,860`).
  - **What happens**: After approving the bulk total above profile budget, `preview_order` sets `requires_second_confirm: true`, Stage 1 returns `SECOND_CONFIRMATION_REQUIRED`, and the High-Value Verification Modal forces explicit Stage-2 confirmation before placing the order.


## Visual Experience Highlights (During Live Walkthrough)
- **Hero Showcase & Adaptive Video (`/`)**: Highlight the interactive *Safety Passport* tab switcher (`Safe Match D2114` vs `Peanut Trap D0010` vs `Diet Guard D0002`), instant city+search entry, and the bottom-right adaptive hero video Play/Pause toggle.
- **Safety Clarity & Frictionless Recovery (`/restaurants/[id]`, `/cart`)**: Point out the FSSAI dietary marks, unambiguous `Excluded Diet` / `Contains allergen` reasons replacing generic fail badges, the **Replace Cart** confirmation sheet on switching kitchens, and the **4.2s Undo Toast** on cart item removal.

## Scenario 4: Twiggy Care Contextual Support, Hinglish Lookup & "Show me how"
- **Setup**: Click the floating **Twiggy Care** button (`"A little help, whenever you need it."`) from any screen.
- **Step 1 (Logged-Out Privacy & Transactional Handoff)**: Ask *"Where is my order?"* before logging in -> safely prompts sign-in without exposing data. Ask *"Order 2 paneer biryanis"* -> explains Twiggy Care's support scope and offers **Open Genie with Request** (pre-filling `/genie?draft=...` cleanly without placing an order).
- **Step 2 (`Show me how` Interactive Guided Tour)**: Signed in, ask *"How do I add a peanut allergy?"* -> click **Show me how** -> Twiggy Care navigates to `/profile`, spotlights `"Allergens to Exclude"`, and walks step-by-step through saving safely.
- **Step 3 (Hinglish Verified Account Card)**: Ask *"Mera order kaha hai?"* -> returns an interactive **Order Status Card** showing your live simulated order ID, kitchen, status, `₹` total, and one-click tracking link.
