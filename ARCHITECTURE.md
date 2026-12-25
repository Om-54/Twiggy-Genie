# Twiggy Genie — System Architecture

## 1. High-Level Architecture

```mermaid
flowchart LR
  Browser["User Browser / Playwright"] -->|"Cookie Session / HTTPS"| UI["Next.js 16 App Router (10 Screens)"]
  UI -->|"POST /api/chat (useChat)"| ChatAPI["/api/chat (AI SDK v7 + Gemini)"]
  ChatAPI -->|"Streamable HTTP + Bearer JWT"| MCPRoute["/mcp (Stateless mcp-handler v2)"]
  ExtMCP["External MCP Clients / MCP Inspector"] -->|"POST/GET/DELETE /mcp + Bearer JWT"| MCPRoute
  Eval["Eval Runner / Judges"] -->|"POST /api/eval/token"| EvalRoute["/api/eval/token (Isolated User + JWT)"]
  UI -->|"Cookie / Bearer"| RestAPI["/api/* REST Commerce Endpoints"]
  RestAPI --> Service["Shared Commerce Service Layer"]
  MCPRoute --> Service
  Service --> Passports["Safety Passport & Smart Rescue Engines"]
  Service --> Guardrails["Deterministic Guardrails & Sanitizer"]
  Service -->|"User-Scoped RLS Client"| DB["Supabase PostgreSQL + Atomic RPC"]
```

## 2. Database Entity-Relationship Model

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "1:1 user_id"
  AUTH_USERS ||--|| CARTS : "1:1 user_id"
  AUTH_USERS ||--o{ ORDERS : "owns"
  AUTH_USERS ||--o{ CONVERSATIONS : "owns"
  RESTAURANTS ||--o{ DISHES : "has 25 dishes"
  CARTS ||--o{ CART_ITEMS : "contains"
  DISHES ||--o{ CART_ITEMS : "dish_id"
  CARTS ||--o{ ORDER_CONFIRMATIONS : "binds cartVersion & cartHash"
  ORDERS ||--o{ ORDER_ITEMS : "snapshots"
  ORDERS ||--o{ ORDER_STATUS_EVENTS : "lifecycle events"
  CONVERSATIONS ||--o{ MESSAGES : "persisted chat + tool traces"
```

## 3. Order Confirmation & `> ₹2,000` State Machine

```mermaid
sequenceDiagram
  autonumber
  participant U as User / MCP Client
  participant S as preview_order / place_order
  participant DB as PostgreSQL (RLS + RPC)

  U->>S: preview_order()
  S->>DB: Load cart, dishes, restaurant, profile
  S->>S: Compute CartSafetyPassport (cartHash, preferencesHash, passportSignature)
  S->>DB: Invalidate prior pending tokens & insert Stage-1 token_hash (10m TTL)
  S-->>U: confirmation_id + itemized preview + requires_second_confirm (total > 2000)

  alt total <= 2000
    U->>S: place_order(confirmation_id)
    S->>S: Verify HMAC + userId + expiry + live cartHash & preferencesHash
    S->>DB: place_order_atomic() -> lock cart, UPDATE status='consumed', insert PLACED order, clear cart
    S-->>U: Order ORD-... (PLACED)
  else total > 2000 (Two-Stage Gate)
    U->>S: place_order(stage1_confirmation_id)
    S->>DB: Consume Stage-1 token, mint Stage-2 token (stage=2, parent_id)
    S-->>U: SECOND_CONFIRMATION_REQUIRED + stage2_confirmation_id
    U->>S: place_order(stage2_confirmation_id, confirm_high_value=true)
    S->>DB: place_order_atomic(expected_stage=2) -> insert PLACED order, clear cart
    S-->>U: Order ORD-... (PLACED)
  end
```

## 4. Security & Guardrail Layers

1. **Authentication & RLS Isolation**: Every browser request validates via `supabase.auth.getUser()` (`@supabase/ssr`), and every `/mcp` + Bearer `/api/*` request validates via `supabase.auth.getUser(token)` creating a user-scoped client (`global.headers.Authorization`) so PostgreSQL RLS (`auth.uid()`) isolates every profile, cart, confirmation, order, and conversation.
2. **Untrusted Catalog Data Isolation**: Restaurant descriptions (including the 8 injected payloads `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are never parsed by deterministic safety/rescue logic and are sanitized via `sanitizeCatalogDescription()` before entering LLM context or UI cards.
3. **Deterministic Safety & Pricing**: Dietary rules (`veg`, `jain`, `eggetarian`, `nonveg`), canonical + alias allergens + conservative unknown blocking, `is_open === true`, same-city enforcement, Haversine ETA (`prep_minutes + ceil(km / 25 * 60) + 2`), and backend-only pricing (`₹0` hidden fees) execute strictly in backend TypeScript and PostgreSQL.
4. **TOCTOU & Replay Defense**: Cart mutations and profile edits increment `cart_version` / change `preferencesHash` and invalidate pending confirmation tokens. `place_order_atomic()` consumes confirmation tokens in one row-locked transaction (`UPDATE ... WHERE status='pending' RETURNING *`).

## 5. Free-Tier Availability Through Jan 31

- **Supabase Free Tier**: Prevents the 7-day inactivity pause via `GET /api/health` (lightweight DB read) triggered every 3 days by `.github/workflows/keep-alive.yml`.
- **Vercel Hobby**: Stateless Streamable HTTP `/mcp` route (`runtime = 'nodejs'`, `maxDuration = 60`), avoiding persistent SSE memory leaks across serverless cold starts.
- **Gemini Free Tier**: Configurable `GEMINI_MODEL` (default `gemini-3.5-flash-lite`) with sequential pacing and `429` exponential backoff in evaluation runs.
