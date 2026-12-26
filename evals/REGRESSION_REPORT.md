# Twiggy Genie — End-to-End Evaluation Report

- **Executed At:** 2026-12-26T21:13:37.387Z
- **Target:** http://localhost:3000
- **Model:** `gemini-3.5-flash-lite`
- **Total Evaluated Cases:** 13
- **Task Success Rate:** 100% (13/13)
- **Constraint Violations:** 0 (Diet: 0, Allergen: 0, Budget: 0)
- **Confirmation Compliance:** 100%
- **Multi-Turn > ₹2,000 Stage-2 Verification:** PASS (Verified Stage-1 -> 428 SECOND_CONFIRMATION_REQUIRED -> Stage-2 placement (ORD-0B3BAF89, ₹2058).)
- **Average Tool Calls / Intent:** 1.08
- **Average Latency:** 10406 ms
- **Token Usage:** 185466 input / 3489 output
- **Estimated AI Cost (USD):** $0.019942 (paid-tier reference rate; $0 on Google AI Studio Free Tier)

## Case Results

| ID | City | Diet | Allergens | Result | Tools | Latency | Notes |
|---:|---|---|---|---|---|---:|---|
| 1 | Bengaluru | veg | peanut | PASS | search_restaurants | 10266 ms | OK |
| 2 | Mumbai | jain | none | PASS | search_restaurants | 9574 ms | OK |
| 3 | Chennai | nonveg | shellfish | PASS | search_restaurants | 8273 ms | OK |
| 4 | Delhi | veg | none | PASS | search_restaurants | 11356 ms | OK |
| 5 | Pune | veg | none | PASS | search_restaurants | 13960 ms | OK |
| 6 | Bengaluru | nonveg | peanut | PASS | search_restaurants | 10341 ms | OK |
| 7 | Bengaluru | veg | dairy | PASS | search_restaurants | 14210 ms | OK |
| 8 | Mumbai | nonveg | none | PASS | search_restaurants | 11985 ms | OK |
| 9 | Delhi | jain | gluten | PASS | search_restaurants | 8192 ms | OK |
| 10 | Hyderabad | veg | soy | PASS | search_restaurants | 7998 ms | OK |
| 11 | Pune | veg | none | PASS | view_cart | 10431 ms | OK |
| 12 | Chennai | nonveg | egg | PASS | search_restaurants, get_menu | 10772 ms | OK |
| 13 | Bengaluru | veg | tree_nut | PASS | search_restaurants | 7918 ms | OK |
