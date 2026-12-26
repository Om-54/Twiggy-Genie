# Twiggy Genie — MCP Streamable HTTP Verification Evidence

**Production HTTPS Endpoint Verified:** `https://twiggy-genie-woad-one.vercel.app/mcp`  
**Local Endpoint Verified (Hosted & Preview):** `http://localhost:3000/mcp`

---

## 1. Official MCP Inspector CLI Verification (Production HTTPS)

Executed directly against `https://twiggy-genie-woad-one.vercel.app/mcp` using a freshly minted isolated evaluator bearer token from `POST https://twiggy-genie-woad-one.vercel.app/api/eval/token` (`Authorization: Bearer [REDACTED]`):

### Commands & Observed Output (Redacted)

```text
INSPECTOR tools/list exit: 0 (--strict mode, zero schema portability warnings)
INSPECTOR tools/list stderr: <empty>
INSPECTOR tools: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order
INSPECTOR get_menu(R001): { exit: 0, restId: 'R001', totalDishes: 25, firstDish: 'D0001' }
INSPECTOR add_to_cart(D0001): { exit: 0, totalRupees: 343, cartFirstDish: 'D0001' }
```

---

## 2. Official `@modelcontextprotocol/sdk` Client Verification (`scripts/verify-mcp-protocol.ts`)

Verified using `Client` + `StreamableHTTPClientTransport` against **`https://twiggy-genie-woad-one.vercel.app/mcp`**:

```text
Verified official MCP Client tools/list: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order
ALL 8 TOOLS VERIFIED OVER OFFICIAL @modelcontextprotocol/sdk Client (ORD-BC6AACC2 -> CANCELLED)
```

Verified protocol checks:
1. **Tool Discovery (`client.listTools()`):** Exact 8 required tools discovered with typed input/output schemas.
2. **Dataset ID Preservation (`get_menu`):** `R001` returned `totalDishes === 25` and `D0001` preserved in `structuredContent`.
3. **Cart & Pricing Integrity (`add_to_cart`, `view_cart`):** Added `D0001` (`quantity: 1`) -> verified backend `totalRupees === 343`.
4. **Confirmation & Atomic Lifecycle (`preview_order`, `place_order`, `track_order`, `cancel_order`):** Placed `ORD-BC6AACC2` (`PLACED`) and cancelled cleanly (`CANCELLED`).

---

## 3. Eval Token, Isolation & Live Gemini MCP Agent Flow (`scripts/smoke-live.ts`)

Executed against **`https://twiggy-genie-woad-one.vercel.app`**:

```text
Running live stack verification against https://twiggy-genie-woad-one.vercel.app...
1. Database connectivity verified.
2. Eval token provisioning verified (User A + User B isolated).
3. MCP tool discovery verified: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order
4. All 8 MCP tools, confirmation security, and user isolation verified.
5. Streaming AI + real multi-step MCP tool call verified.
ALL LIVE VERIFICATION CHECKS PASSED!
```

Verified behaviors:
- Unauthenticated `/mcp` requests fail closed (`401 AUTH_REQUIRED`).
- `POST /api/eval/token` provisions distinct isolated evaluator users (`User A` & `User B`).
- User B cannot view, place, track, or cancel User A's cart, confirmation token, or order.
- `/api/chat` on Vercel (`bom1`) executes live Gemini (`gemini-3.5-flash-lite`) tool calls against `https://twiggy-genie-woad-one.vercel.app/mcp`.

---

## 4. Live PostgREST RLS, Guardrails & Concurrency Verification (`scripts/verify-live-security.ts`)

Executed against **`https://twiggy-genie-woad-one.vercel.app`**:

```text
1. Direct PostgREST RLS tampering + RPC revocation verified blocked.
2. Backend diet, allergen, closed kitchen, quantity=0, and max_budget guardrails verified.
3. Post-preview profile/address invalidation (409 CART_CHANGED) verified.
4. > ₹2,000 Stage-1 -> Stage-2 + concurrent duplicate order prevention verified.
ALL LIVE SECURITY & GUARDRAIL VERIFICATIONS PASSED!
```
