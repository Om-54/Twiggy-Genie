# Twiggy Genie — Dependency Decisions & Verification Checklist

> **Last Updated:** 2026-12-25  
> **Owner:** Agent 2 (Technical Research & Resource Specialist)  
> **Runtime Baseline Verified Locally:** `node v23.10.0`, `npm 10.9.2` (satisfies AI SDK v7 requirement of Node.js `>= 22`)

---

## 1. Core Application & UI Dependencies

| Package | Verified Latest (2026-12-25) / Target | Purpose | Alternatives Considered | Trade-Offs & Warnings |
|---|---|---|---|---|
| `next` | `16.5.3` (`^16.5.0`) | Full-stack React App Router framework, `/mcp` + `/api/*` Route Handlers, `proxy.ts`, SSR/RSC | Remix / React Router v7; standalone Express backend | Next.js 16 uses **`proxy.ts`** instead of `middleware.ts`, async `cookies()`, and Turbopack by default. Avoid Edge runtime for `/mcp` and `/api/chat`. |
| `react` / `react-dom` | `19.3.1` (`^19.3.0`) | UI runtime aligned with Next.js 16 and `@ai-sdk/react` | React 18 (incompatible with Next 16 defaults) | Must pair with React 19 compatible `@testing-library/react` and `@types/react`. |
| `typescript` | `5.9.3` (pinned `< 6.1.0`) | Strict static typing (`strict: true`, `noUncheckedIndexedAccess: true`) across DB, MCP tools, guardrails, and UI | TS 7.1.2 (blocked by `eslint-config-next@16.5.3` peer `<6.1.0`) | `eslint-config-next@16.5.3` enforces `typescript >=4.8.4 <6.1.0`; pinned `5.9.3`. |
| `tailwindcss` + `@tailwindcss/postcss` + `postcss` | `tailwindcss@^4.3.5` | CSS-first Tailwind v4 styling (`@import "tailwindcss";` + `@theme inline`) | Tailwind v3 (`tailwind.config.js`); CSS Modules | **WARNING:** Use **`@tailwindcss/postcss`** in `postcss.config.mjs` for Next.js (do NOT use `@tailwindcss/vite`). |
| `shadcn` CLI (`tw-animate-css`, `clsx`, `tailwind-merge`, `class-variance-authority`) | Managed via `npx shadcn@latest init` | Accessible Tailwind v4 primitives (`components/ui/*`, `components.json` with `"config": ""`) | Material UI / Chakra UI (heavier bundle, slower customization) | Run `shadcn@latest init` after Next.js + Tailwind v4 scaffold so `globals.css` gets proper `@theme inline` tokens. |
| `lucide-react` | `1.96.0` (`^1.96.0`) | Crisp icons for Genie chat, Safety Passport, Smart Rescue, and cart | Heroicons; Tabler Icons | Standard icon library configured by `shadcn` (`"iconLibrary": "lucide"`). |
| `zod` | `4.6.7` (`^4.1.8`) | Strict runtime schema validation for MCP tool `inputSchema`, API payloads, and env vars | Valibot; Yup | **CRITICAL:** `mcp-handler@^2` and `@modelcontextprotocol/server@^2` target **`zod@^4`**. Pin `>= 4.1.8` to avoid `ai@7` Zod v4 type-instantiation / `zod-to-json-schema` pitfalls. |

---

## 2. Database & Authentication Dependencies

| Package | Verified Latest (2026-12-25) / Target | Purpose | Alternatives Considered | Trade-Offs & Warnings |
|---|---|---|---|---|
| `@supabase/supabase-js` | `2.121.0` (`^2.121.0`) | Postgres data queries, admin user provisioning (`auth.admin.createUser`), stateless Bearer JWT verification (`getUser(token)`) | Prisma / Drizzle + NextAuth (more setup, loses native Postgres RLS integration with Auth JWTs) | Never expose `SUPABASE_SERVICE_ROLE_KEY` in client bundles or user-scoped query paths. Use stateless `createClient` with `global.headers.Authorization` for Bearer routes so Postgres RLS applies. |
| `@supabase/ssr` | `0.12.7` (`^0.12.0`) | Cookie-backed Next.js 16 SSR/Route Handler/Proxy session management (`createServerClient`, `createBrowserClient`) | Custom cookie parsing; `@supabase/auth-helpers-nextjs` (deprecated) | Always use `getAll` / `setAll` cookie adapters (NOT legacy `get`/`set`/`remove`) and ALWAYS call `supabase.auth.getUser()` (never `getSession()`) for authentication checks. |

---

## 3. MCP Server & Client Interoperability Dependencies

| Package | Verified Latest (2026-12-25) / Target | Purpose | Alternatives Considered | Trade-Offs & Warnings |
|---|---|---|---|---|
| `mcp-handler` | `2.x` (`^2`) | Vercel Next.js App Router adapter (`createMcpHandler`, `withMcpAuth`) exposing stateless Streamable HTTP at `app/mcp/route.ts` | Hand-rolled JSON-RPC + `StreamableHTTPServerTransport` | **Breaking change v1 $\rightarrow$ v2:** `basePath` option was removed; file path `app/mcp/route.ts` directly determines `/mcp`. Do NOT wrap `OPTIONS` in `withMcpAuth`. |
| `@modelcontextprotocol/server` | `2.6.0` (`^2.6.0`) | Official MCP SDK v2 server (`McpServer`, `AuthInfo`, `server.registerTool`) | Legacy `@modelcontextprotocol/sdk` v1 (`1.32.3`) `server.tool()` | Matches `mcp-handler@^2`. Access authenticated user context inside tools via `ctx.http?.authInfo`. |
| `@modelcontextprotocol/sdk` | `1.32.3` (only if `StreamableHTTPClientTransport` is imported explicitly) | Optional if explicitly instantiating `StreamableHTTPClientTransport` (`@modelcontextprotocol/sdk/client/streamableHttp.js`) | `@ai-sdk/mcp` built-in `transport: { type: 'http', url, headers }` (recommended) | Prefer `@ai-sdk/mcp`'s built-in `{ type: 'http', url, headers }` first to avoid pulling both MCP SDK v1 and v2 into the dependency tree unless needed by tests. |
| `@modelcontextprotocol/inspector` | Executed on demand via `npx @modelcontextprotocol/inspector@latest` | Interactive & CLI verification of `/mcp` tool schemas, auth headers, and Streamable HTTP compliance | Custom curl JSON-RPC scripts only | Does not need to be bundled in `package.json`; run via `npx` against local and Vercel `/mcp`. |

---

## 4. Vercel AI SDK & Gemini LLM Dependencies

| Package | Verified Latest (2026-12-25) / Target | Purpose | Alternatives Considered | Trade-Offs & Warnings |
|---|---|---|---|---|
| `ai` | `7.1.20` (`^7.1.20`) | Core streaming & multi-step tool loop (`streamText`, `convertToModelMessages`, `isStepCount`, `DefaultChatTransport` via `ai/ui`) | Raw `@google/genai` SDK (requires reimplementing streaming UI protocol & tool loops); LangChain.js (heavier abstraction) | **BREAKING CHANGES IN AI SDK v7:**<br>1. `stepCountIs` $\rightarrow$ **`isStepCount`**<br>2. `onFinish` $\rightarrow$ **`onEnd`**<br>3. `system` $\rightarrow$ **`instructions`**<br>4. Node.js `>= 22`, ESM-only<br>5. `convertToModelMessages` rejects `{ role: 'system' }` inside client message arrays. |
| `@ai-sdk/react` | `4.0.216` (`^4.0.0`) | React 19 `useChat` hook (`sendMessage`, `status`, `messages[].parts`) | Custom `fetch` SSE reader | In v4 (`ai` v7), manage input state explicitly in React and call `sendMessage({ text })`; render `message.parts` instead of `message.content`. |
| `@ai-sdk/google` | `4.0.146` (`^4.0.0`) | Google Gemini provider (`google(process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite')`) | `@ai-sdk/openai` / `@ai-sdk/anthropic` (not free-tier Gemini stack) | Gemini free-tier caps: `gemini-3.5-flash-lite` (15 RPM / 500 RPD) vs `gemini-3.8-flash` (5 RPM / 20 RPD). Older `gemini-2.5-*` models are retired. |
| `@ai-sdk/mcp` | `2.0.115` (`^2.0.0`) | Connects `/api/chat` to `/mcp` via `createMCPClient`, discovers tools dynamically, forwards per-user Bearer JWT | Direct local function imports (violates genuine MCP client-server architecture!) | **CRITICAL:** Close `mcpClient` in `onEnd`, `onAbort`, and setup `catch` — **NEVER** in a synchronous `finally` block wrapping `return result.toUIMessageStreamResponse()`. |

---

## 5. Testing, Tooling & Dev Dependencies

| Package | Verified Latest (2026-12-25) / Target | Purpose | Alternatives Considered | Trade-Offs & Warnings |
|---|---|---|---|---|
| `vitest` | `3.2.4` (paired with `@vitejs/plugin-react@4.7.0`, `vite@6.4.6`, `@testing-library/jest-dom@6.10.0`) | Fast unit & integration tests (guardrails, sanitizer, canonical cart hash, client components) | Vitest 5.1.2 / 4.x (hit npm 10.9.2 circular `peerOptional` `edgesOut` crash) | Cannot test async RSC pages directly (use Playwright for those). Pinned `3.2.4` + `resolve.alias` in `vitest.config.ts` for clean zero-flag `npm install`. |
| `@playwright/test` | `1.66.1` | Full E2E browser testing (auth, 3-column Genie workspace, cart/order/double-confirm flows) | Cypress (heavier runner) | Install Chromium binary (`npx playwright install chromium`) in CI / local dev. |
| `tsx` | `4.23.16` | Run TypeScript seed (`scripts/seed.ts`) & eval (`scripts/evaluate.ts`) scripts cleanly under Node 23 + ESM | `ts-node` (legacy ESM friction) | Zero-config ESM TypeScript execution for CLI scripts. |
| `eslint` + `eslint-config-next` | `9.39.5` + `16.5.3` | Next.js & React hooks linting | ESLint 10 (peer compatibility risk with `eslint-plugin-react`) | Pinned `eslint@9.39.5` aligned with `eslint-config-next@16.5.3`. |

---

## 6. Mandatory `npm install` & Phase Smoke-Test Verification Checklist

When Agent 4 scaffolds `twiggy-genie/` and has outbound network access to install packages, execute and record every check below before proceeding past Phase 1 / Phase 3 / Phase 4:

1. **Scaffold & Peer Dependency Resolution Check:**
   - [ ] Run `npx create-next-app@latest` (or `npm install`) and verify **zero** `ERESOLVE` peer conflicts among `next`, `react`, `typescript`, `zod`, `ai`, `@ai-sdk/mcp`, `@ai-sdk/google`, `@ai-sdk/react`, `mcp-handler`, and `@modelcontextprotocol/server`.
   - [ ] Record exact resolved versions from `package-lock.json` (`next`, `typescript`, `zod`, `ai`, `@ai-sdk/mcp`, `mcp-handler`, `@modelcontextprotocol/server`, `@supabase/ssr`).
2. **TypeScript Export Smoke Verification (AI SDK v7 + `mcp-handler` v2):**
   - [ ] Confirm in `node_modules/ai` TypeScript definitions whether `isStepCount`, `onEnd`, `instructions`, `convertToModelMessages`, and `result.toUIMessageStreamResponse()` exist with expected signatures.
   - [ ] Confirm `DefaultChatTransport` import path (`'ai/ui'` vs `'ai'`) in installed `@ai-sdk/react` / `ai`.
   - [ ] Confirm `mcp-handler` exports `{ createMcpHandler, withMcpAuth }` and tool callback context exposes `ctx.http?.authInfo` in `@modelcontextprotocol/server`.
3. **Next.js 16 `proxy.ts` & Tailwind v4 Check:**
   - [ ] Confirm `npm run build` compiles `src/proxy.ts` cleanly and `@tailwindcss/postcss` compiles `src/app/globals.css`.
   - [ ] Confirm `GET /api/health` and `POST /mcp` do **not** trigger a `307` redirect to `/login`.
4. **Live Gemini Model & Quota Smoke Test:**
   - [ ] Query `https://generativelanguage.googleapis.com/v1beta/models?key=$GOOGLE_GENERATIVE_AI_API_KEY` (server-side script, never logged with key) to verify `gemini-3.5-flash-lite` (and optional fallback models) are enabled on the active API key.
   - [ ] Verify single multi-step tool call returns streamed chunks and `mcpClient.close()` fires cleanly without premature stream abortion.
5. **MCP Inspector & Bearer Auth Check:**
   - [ ] Verify unauthenticated `POST /mcp` returns `401`, `OPTIONS /mcp` returns `204` with CORS headers, and `npx @modelcontextprotocol/inspector@latest` lists all 8 tools when given a valid `/api/eval/token` Bearer JWT.
