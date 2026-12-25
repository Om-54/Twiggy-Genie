# Twiggy Genie — Honest AI Usage Log

This log documents all AI assistance used during the development of Twiggy Genie for India AI Open 2026 Round 2, per competition rules permitting AI tools with transparent disclosure and full author comprehension.

## Agent & Tool Roles Used

- **Orchestrator (Google Antigravity / Gemini)**: Architecture coordination, task decomposition, integration reviews, verification tracking.
- **Agent 1 (`agent-1-auditor`)**: Dataset validation, requirements traceability, adversarial test planning, independent rubric audit.
- **Agent 2 (`agent-2-researcher`)**: SDK compatibility research, MCP/Next.js/AI SDK/Supabase security architecture analysis.
- **Agent 3 (`agent-3-usp`)**: Genie Safety Passport and Genie Smart Rescue deterministic engine design, UX layout design, USP boundary tests.
- **Agent 4 (`agent-4-engineer`)**: Full-stack implementation, database schema & seeding, commerce backend, MCP server, Genie agent, frontend UI, evaluation runner.

## Session Log

- **2026-12-25 (Phase 0 Kickoff)**: Extracted attached dataset `1797832421911-twiggy_genie_v1.zip` into `twiggy-genie/data/`. Defined 4 specialized subagents and initiated parallel dataset analysis, technical stack research, and USP design.
- **2026-12-25 (Phases 1–5 Implementation)**: Pinned shared contracts (`DEC-003`–`DEC-008`). Built Next.js 16 + TypeScript + Supabase schema & RLS migration (`0001_initial_schema.sql`), deterministic Safety Passport & Smart Rescue engines (`agent-3-usp`), shared Commerce Service & Guardrails, remote Streamable HTTP `/mcp` server (8 exact tools), `/api/eval/token`, `/api/chat` Gemini + MCP client integration, all 10 responsive UI screens, Web Speech voice controls, `scripts/evaluate.ts`, `scripts/smoke-live.ts`, and 38 passing offline tests across 7 Vitest suites (`tsc`, `eslint`, `vitest`, `next build` all verified green).
- **2026-12-25 (Interim Audit & Security Remediation)**: Sequential Agent 1 security & quality audit (`docs/AUDIT_REPORT.md`) uncovered 3 Critical, 7 High, 7 Medium, and 3 Low issues. Sequential Agent 3 (`src/lib/smart-rescue/engine.ts`) and Agent 4 / Orchestrator remediated all 20 findings: PostgREST RLS write lockdown + `place_order_atomic` / `handle_new_user_profile` hardening, cart `quantity=0` & `max_budget` guardrail enforcement, `409 CART_CHANGED` ordering + Stage-1/Stage-2 parity, `/api/chat` SSRF + history + `429` fallback + `messageMetadata` usage, fail-closed `401` session resolution, and strict evaluation harness grading. Verified green (`tsc`, `eslint`, 42/42 Vitest tests, `next build` 32 routes, 8/8 Playwright Chromium smoke tests).
- **2026-12-26 (Isolated Local Preview, Official MCP Protocol Verification & Priority-2 Bonuses)**: Implemented fail-closed `TWIGGY_LOCAL_PREVIEW=true` adapter (`preview-mode.ts`, `local-preview-store.ts`, `/api/local/auth`), deterministic MCP-backed Local Demo Genie (`local-demo-agent.ts`), Explorer filter dropdowns (`Dietary`, `Exclude allergen`, `Minimum rating`), `LOCAL_SETUP.md` + local npm lifecycle scripts (`setup:local`, `reset:local`, `dev:local`, `stop:local`, `test:local`), `scripts/verify-mcp-protocol.ts` (`@modelcontextprotocol/sdk` `Client` + `StreamableHTTPClientTransport`) + `docs/MCP_VERIFICATION.md`, Priority-2 bonus features (`order-memory.ts`, `/api/orders/usual`, `/api/orders/[id]/stream` SSE push + `LiveOrderTrackerCard`), Stage-2 confirmation payload fix (`app/checkout/page.tsx`), and `/signup` + `/login` health race-condition fix.
