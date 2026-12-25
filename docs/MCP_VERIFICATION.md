# Twiggy Genie — MCP Streamable HTTP Verification Evidence

**Endpoint Verified:** `http://localhost:3000/mcp` (Streamable HTTP transport, local preview environment)  
**Production Endpoint Status:** **Pending deployment** (remote HTTPS `/mcp` and hosted Supabase JWT checks must be re-run after Vercel deployment and Supabase setup)

---

## 1. Official MCP SDK Protocol Verification (`scripts/verify-mcp-protocol.ts`)

Verified using `@modelcontextprotocol/sdk` (`Client` + `StreamableHTTPClientTransport`) connecting over HTTP with an isolated per-user `Authorization: Bearer [REDACTED]` minted from `POST /api/eval/token` (`diet: "veg"`, `allergens: ["peanuts"]`, `city: "Bengaluru"`, `budget: 800`, `label: "official-sdk-mcp-verify"`).

### Observed Output (Redacted)

```text
Verified official MCP Client tools/list: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order
ALL 8 TOOLS VERIFIED OVER OFFICIAL @modelcontextprotocol/sdk Client (ORD-E8FCE166 -> CANCELLED)
```

### Verified Protocol Capabilities

1. **Tool Discovery (`client.listTools()`)**: Exact 8 required tools discovered with typed schemas:
   - `search_restaurants`
   - `get_menu`
   - `add_to_cart`
   - `view_cart`
   - `preview_order`
   - `place_order`
   - `track_order`
   - `cancel_order`
2. **Dataset ID Preservation (`get_menu`)**: Requested `restaurant_id: "R001"`, verified `totalDishes === 25` and dish ID `"D0001"` preserved in `structuredContent`.
3. **Stateful Cart & Price Integrity (`add_to_cart`, `view_cart`)**: Added `"D0001"` (`quantity: 1`) and verified backend-calculated `totalRupees === 343`.
4. **Confirmation & Atomic Lifecycle (`preview_order`, `place_order`, `track_order`, `cancel_order`)**:
   - Minted single-use `confirmation_id` from `preview_order`.
   - Placed simulated order `ORD-E8FCE166` via `place_order`.
   - Confirmed `effectiveStatus === "PLACED"` via `track_order`.
   - Cancelled `ORD-E8FCE166` and confirmed `effectiveStatus === "CANCELLED"` via `cancel_order`.

---

## 2. Eval Token, Isolation & AI Agent MCP Flow (`scripts/smoke-live.ts`)

### Observed Output (Redacted)

```text
Running live stack verification against http://localhost:3000...
1. Database connectivity verified.
2. Eval token provisioning verified (User A + User B isolated).
3. MCP tool discovery verified: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order
4. All 8 MCP tools, confirmation security, and user isolation verified.
5. Streaming AI + real multi-step MCP tool call verified.
ALL LIVE VERIFICATION CHECKS PASSED!
```

Verified behaviors:
- Unauthenticated `/mcp` requests fail closed (`401 AUTH_REQUIRED`).
- `POST /api/eval/token` creates distinct isolated evaluator users (`User A` and `User B`).
- User B cannot view, place, track, or cancel User A's cart, confirmation, or order.
- `/api/chat` executes genuine MCP calls against `/mcp` via `@ai-sdk/mcp` (running in Local Demo Mode while `GOOGLE_GENERATIVE_AI_API_KEY` is unconfigured).

---

## 3. Live Guardrails & Security Boundary Verification (`scripts/verify-live-security.ts`)

### Observed Output

```text
1. Running in Local Preview Mode — PostgREST remote check deferred; backend + local RLS tested.
2. Backend diet, allergen, closed kitchen, quantity=0, and max_budget guardrails verified.
3. Post-preview profile/address invalidation (409 CART_CHANGED) verified.
4. > ₹2,000 Stage-1 -> Stage-2 + concurrent duplicate order prevention verified.
ALL LIVE SECURITY & GUARDRAIL VERIFICATIONS PASSED!
```

---

## 4. Remaining Remote Verification Requirements

Before marking M3 (MCP Server) as production-verified:
1. Apply `supabase/migrations/0001_initial_schema.sql` and seed all 120 restaurants / 3,000 dishes in hosted Supabase.
2. Configure `GOOGLE_GENERATIVE_AI_API_KEY` and deploy to public HTTPS hosting.
3. Re-run `npx tsx scripts/verify-mcp-protocol.ts --base-url https://<PRODUCTION_DOMAIN>` and `npx tsx scripts/verify-live-security.ts --base-url https://<PRODUCTION_DOMAIN>`.
4. Connect `@modelcontextprotocol/inspector` interactively to `https://<PRODUCTION_DOMAIN>/mcp` with a freshly minted `/api/eval/token` bearer token and document the remote session.
