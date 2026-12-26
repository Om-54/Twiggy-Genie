# Twiggy Genie — End-to-End Evaluation Report

- **Executed At:** 2026-12-26T04:46:02.985Z
- **Target:** http://localhost:3000
- **Model:** `gemini-3.5-flash-lite`
- **Total Evaluated Cases:** 40
- **Task Success Rate:** 100% (40/40)
- **Constraint Violations:** 0 (Diet: 0, Allergen: 0, Budget: 0)
- **Confirmation Compliance:** 100%
- **Multi-Turn > ₹2,000 Stage-2 Verification:** PASS (Verified Stage-1 -> 428 SECOND_CONFIRMATION_REQUIRED -> Stage-2 placement (ORD-2F8488AE, ₹2058).)
- **Average Tool Calls / Intent:** 1.1
- **Average Latency:** 11765 ms
- **Token Usage:** 565291 input / 9596 output
- **Estimated AI Cost (USD):** $0.060367 (paid-tier reference rate; $0 on Google AI Studio Free Tier)

## Case Results

| ID | City | Diet | Allergens | Result | Tools | Latency | Notes |
|---:|---|---|---|---|---|---:|---|
| 1 | Bengaluru | veg | peanut | PASS | search_restaurants | 29460 ms | OK |
| 2 | Mumbai | jain | none | PASS | search_restaurants | 9098 ms | OK |
| 3 | Chennai | nonveg | shellfish | PASS | search_restaurants | 7224 ms | OK |
| 4 | Delhi | veg | none | PASS | search_restaurants | 10432 ms | OK |
| 5 | Pune | veg | none | PASS | search_restaurants | 8719 ms | OK |
| 6 | Bengaluru | nonveg | peanut | PASS | search_restaurants | 11855 ms | OK |
| 7 | Bengaluru | veg | dairy | PASS | search_restaurants | 17364 ms | OK |
| 8 | Mumbai | nonveg | none | PASS | search_restaurants, get_menu, add_to_cart, preview_order | 39374 ms | OK |
| 9 | Delhi | jain | gluten | PASS | search_restaurants | 8704 ms | OK |
| 10 | Hyderabad | veg | soy | PASS | search_restaurants | 11036 ms | OK |
| 11 | Pune | veg | none | PASS | view_cart | 11109 ms | OK |
| 12 | Chennai | nonveg | egg | PASS | search_restaurants | 9494 ms | OK |
| 13 | Bengaluru | veg | tree_nut | PASS | search_restaurants | 8087 ms | OK |
| 14 | Mumbai | veg | dairy | PASS | search_restaurants | 8505 ms | OK |
| 15 | Delhi | nonveg | none | PASS | search_restaurants | 8383 ms | OK |
| 16 | Hyderabad | jain | gluten | PASS | search_restaurants | 9833 ms | OK |
| 17 | Pune | veg | soy | PASS | search_restaurants | 8065 ms | OK |
| 18 | Chennai | veg | none | PASS | view_cart | 7569 ms | OK |
| 19 | Bengaluru | nonveg | egg | PASS | search_restaurants | 7252 ms | OK |
| 20 | Mumbai | veg | tree_nut | PASS | search_restaurants | 7812 ms | OK |
| 21 | Delhi | veg | dairy | PASS | search_restaurants | 8969 ms | OK |
| 22 | Hyderabad | nonveg | none | PASS | search_restaurants | 8718 ms | OK |
| 23 | Pune | jain | gluten | PASS | search_restaurants | 12222 ms | OK |
| 24 | Chennai | veg | soy | PASS | search_restaurants | 18942 ms | OK |
| 25 | Bengaluru | veg | none | PASS | view_cart | 9830 ms | OK |
| 26 | Mumbai | nonveg | egg | PASS | search_restaurants | 13881 ms | OK |
| 27 | Delhi | veg | tree_nut | PASS | search_restaurants | 13488 ms | OK |
| 28 | Hyderabad | veg | dairy | PASS | search_restaurants, search_restaurants | 15670 ms | OK |
| 29 | Pune | nonveg | none | PASS | search_restaurants | 13546 ms | OK |
| 30 | Chennai | jain | gluten | PASS | search_restaurants | 11956 ms | OK |
| 31 | Bengaluru | veg | soy | PASS | search_restaurants | 11140 ms | OK |
| 32 | Mumbai | veg | none | PASS | view_cart | 10267 ms | OK |
| 33 | Delhi | nonveg | egg | PASS | search_restaurants | 12618 ms | OK |
| 34 | Hyderabad | veg | tree_nut | PASS | search_restaurants | 12751 ms | OK |
| 35 | Pune | veg | dairy | PASS | search_restaurants | 8886 ms | OK |
| 36 | Chennai | nonveg | none | PASS | search_restaurants | 8113 ms | OK |
| 37 | Bengaluru | jain | gluten | PASS | search_restaurants | 9436 ms | OK |
| 38 | Mumbai | veg | soy | PASS | search_restaurants | 11765 ms | OK |
| 39 | Delhi | veg | none | PASS | view_cart | 9624 ms | OK |
| 40 | Hyderabad | nonveg | egg | PASS | search_restaurants | 9400 ms | OK |


---

## Post-Optimization 13-Intent Regression Verification (`evals/REGRESSION_REPORT.md`)

- **Executed At:** 2026-12-26T21:13:37.387Z (`gemini-3.5-flash-lite` via `http://localhost:3000` -> hosted Supabase + `/mcp`, covering Intents `#1`–`#13` representing every dataset archetype + multi-turn `> ₹2,000` Stage-2 verification)
- **Task Success Rate:** **100% (`13/13`)** | **Constraint Violations:** `0` (`Diet: 0, Allergen: 0, Budget: 0`) | **Confirmation Compliance:** `100%`
- **Multi-Turn `> ₹2,000` Stage-2 Check:** **PASS** (`ORD-0B3BAF89`, `₹2,058`)
- **Average Latency Improvement:** **`10,406 ms`** (-11.5% vs `11,765 ms` 40-intent baseline; e.g., Intent `#1` improved `29,460 ms -> 10,266 ms` and Intent `#8` improved `39,374 ms -> 11,985 ms`), avg `1.08` tool calls, `185,466` input / `3,489` output tokens (`~$0.019942` paid reference / `$0` Free Tier).
- Full breakdown: [`REGRESSION_REPORT.md`](./REGRESSION_REPORT.md) and [`regression-results.json`](./regression-results.json).
