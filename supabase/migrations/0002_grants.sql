-- Twiggy Genie — Explicit Schema & Role Grants
-- Ensures compatibility across Supabase projects where SQL Editor tables require explicit GRANTs.

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Service role owns full privileged backend, seeding, rate-limit, and RPC access
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- Anonymous / public read-only catalog access
GRANT SELECT ON public.restaurants, public.dishes TO anon;

-- Authenticated user privileges (RLS + triggers enforce ownership; protected commerce tables stay SELECT-only)
GRANT SELECT ON public.restaurants, public.dishes TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.carts, public.cart_items, public.order_confirmations, public.orders, public.order_items, public.order_status_events, public.tool_audit_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations, public.messages TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
