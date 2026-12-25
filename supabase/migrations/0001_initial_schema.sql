-- Twiggy Genie — Initial PostgreSQL Schema, RLS Policies, Indexes & Atomic Order RPC
-- Preserves exact dataset IDs R001-R120 and D0001-D3000.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. SHARED TRIGGER HELPERS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. CATALOG TABLES (PUBLIC READ, SERVICE_ROLE WRITE)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.restaurants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL CHECK (city IN ('Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune')),
  cuisine TEXT NOT NULL,
  description TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  rating NUMERIC(2, 1) NOT NULL,
  open_hours TEXT NOT NULL,
  is_open BOOLEAN NOT NULL,
  price_band SMALLINT NOT NULL CHECK (price_band BETWEEN 1 AND 4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dishes (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  veg_type TEXT NOT NULL CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
  jain_friendly BOOLEAN NOT NULL,
  spice_level SMALLINT NOT NULL CHECK (spice_level BETWEEN 0 AND 5),
  allergens TEXT[] NOT NULL DEFAULT '{}',
  price INTEGER NOT NULL CHECK (price > 0),
  prep_minutes INTEGER NOT NULL CHECK (prep_minutes > 0),
  rating NUMERIC(2, 1) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- NOTE: Intentionally NO UNIQUE(restaurant_id, name) on dishes because dataset R004 has
-- distinct dish IDs D0076 and D0079 sharing exact name 'Paneer Biryani'.

CREATE INDEX IF NOT EXISTS idx_restaurants_city_open ON public.restaurants (city, is_open);
CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine ON public.restaurants (cuisine);
CREATE INDEX IF NOT EXISTS idx_dishes_restaurant_id ON public.dishes (restaurant_id);
CREATE INDEX IF NOT EXISTS idx_dishes_diet_price ON public.dishes (veg_type, jain_friendly, price);
CREATE INDEX IF NOT EXISTS idx_dishes_allergens_gin ON public.dishes USING GIN (allergens);

ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dishes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS restaurants_public_read ON public.restaurants;
CREATE POLICY restaurants_public_read ON public.restaurants
  FOR SELECT USING (true);

DROP POLICY IF EXISTS dishes_public_read ON public.dishes;
CREATE POLICY dishes_public_read ON public.dishes
  FOR SELECT USING (true);

-- ============================================================================
-- 3. USER PROFILES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  delivery_address TEXT NOT NULL DEFAULT 'City Center',
  city TEXT NOT NULL DEFAULT 'Bengaluru' CHECK (city IN ('Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune')),
  diet TEXT NOT NULL DEFAULT 'veg' CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
  allergens TEXT[] NOT NULL DEFAULT '{}',
  default_budget INTEGER CHECK (default_budget IS NULL OR default_budget > 0),
  max_eta_minutes INTEGER CHECK (max_eta_minutes IS NULL OR max_eta_minutes > 0),
  spice_min SMALLINT CHECK (spice_min IS NULL OR spice_min BETWEEN 0 AND 5),
  spice_max SMALLINT CHECK (spice_max IS NULL OR spice_max BETWEEN 0 AND 5),
  delivery_lat DOUBLE PRECISION,
  delivery_lng DOUBLE PRECISION,
  is_eval BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_profiles_spice_range CHECK (spice_min IS NULL OR spice_max IS NULL OR spice_min <= spice_max)
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = user_id AND is_eval = false);

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.protect_profile_immutable_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF COALESCE(auth.role(), '') = 'authenticated' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Cannot change profile user_id';
    END IF;
    IF NEW.is_eval IS DISTINCT FROM OLD.is_eval THEN
      RAISE EXCEPTION 'Cannot change profile is_eval flag';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Cannot change profile email directly';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_immutable ON public.profiles;
CREATE TRIGGER trg_profiles_immutable
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_immutable_fields();

-- Auto-provision a default profile when a new auth user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_city TEXT;
  v_diet TEXT;
  v_name TEXT;
BEGIN
  v_city := COALESCE(NEW.raw_user_meta_data->>'city', 'Bengaluru');
  IF v_city NOT IN ('Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune') THEN
    v_city := 'Bengaluru';
  END IF;

  v_diet := COALESCE(NEW.raw_user_meta_data->>'diet', 'veg');
  IF v_diet NOT IN ('veg', 'jain', 'eggetarian', 'nonveg') THEN
    v_diet := 'veg';
  END IF;

  v_name := COALESCE(NEW.raw_user_meta_data->>'name', split_part(COALESCE(NEW.email, 'User'), '@', 1));

  -- Always start non-eval on trigger; /api/eval/token explicitly marks is_eval=true via service_role.
  INSERT INTO public.profiles (user_id, name, email, city, diet, is_eval)
  VALUES (
    NEW.id,
    v_name,
    COALESCE(NEW.email, ''),
    v_city,
    v_diet,
    false
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_profile();

-- ============================================================================
-- 4. CARTS & CART ITEMS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.carts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  restaurant_id TEXT REFERENCES public.restaurants(id) ON DELETE SET NULL,
  cart_version INTEGER NOT NULL DEFAULT 1,
  canonical_hash TEXT NOT NULL DEFAULT '',
  active_budget_rupees INTEGER CHECK (active_budget_rupees IS NULL OR active_budget_rupees > 0),
  delivery_address TEXT NOT NULL DEFAULT '',
  delivery_lat DOUBLE PRECISION,
  delivery_lng DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id UUID NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
  dish_id TEXT NOT NULL REFERENCES public.dishes(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_snapshot INTEGER NOT NULL CHECK (unit_price_snapshot > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cart_id, dish_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_cart_id ON public.cart_items (cart_id);

DROP TRIGGER IF EXISTS trg_carts_updated_at ON public.carts;
CREATE TRIGGER trg_carts_updated_at
  BEFORE UPDATE ON public.carts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_cart_items_updated_at ON public.cart_items;
CREATE TRIGGER trg_cart_items_updated_at
  BEFORE UPDATE ON public.cart_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;

-- Strict server-side write isolation: authenticated clients can only SELECT own cart rows;
-- all cart mutations must pass through Next.js commerce guardrails + service_role.
DROP POLICY IF EXISTS carts_own_all ON public.carts;
DROP POLICY IF EXISTS carts_select_own ON public.carts;
CREATE POLICY carts_select_own ON public.carts
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS cart_items_own_all ON public.cart_items;
DROP POLICY IF EXISTS cart_items_select_own ON public.cart_items;
CREATE POLICY cart_items_select_own ON public.cart_items
  FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = auth.uid()));

-- ============================================================================
-- 5. ORDER CONFIRMATIONS (SINGLE-USE, CART-BOUND, SHORT-LIVED)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.order_confirmations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cart_id UUID NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL REFERENCES public.restaurants(id),
  cart_version INTEGER NOT NULL,
  cart_hash TEXT NOT NULL,
  preferences_hash TEXT NOT NULL,
  passport_signature TEXT NOT NULL,
  total_rupees INTEGER NOT NULL CHECK (total_rupees > 0),
  stage SMALLINT NOT NULL DEFAULT 1 CHECK (stage IN (1, 2)),
  requires_second_confirm BOOLEAN NOT NULL DEFAULT false,
  parent_confirmation_id UUID REFERENCES public.order_confirmations(id) ON DELETE SET NULL,
  passport_snapshot JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'consumed', 'expired', 'invalidated')),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_confirmations_cart_status ON public.order_confirmations (cart_id, status);
CREATE INDEX IF NOT EXISTS idx_order_confirmations_user_id ON public.order_confirmations (user_id, created_at DESC);

ALTER TABLE public.order_confirmations ENABLE ROW LEVEL SECURITY;

-- Authenticated clients can only inspect own confirmations; creation/consumption are server/RPC-only.
DROP POLICY IF EXISTS order_confirmations_select_own ON public.order_confirmations;
CREATE POLICY order_confirmations_select_own ON public.order_confirmations
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS order_confirmations_insert_own ON public.order_confirmations;
DROP POLICY IF EXISTS order_confirmations_update_own ON public.order_confirmations;

-- ============================================================================
-- 6. ORDERS, ORDER ITEMS & ORDER STATUS EVENTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL REFERENCES public.restaurants(id),
  restaurant_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PLACED' CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  subtotal_rupees INTEGER NOT NULL CHECK (subtotal_rupees > 0),
  delivery_fee_rupees INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee_rupees = 0),
  total_rupees INTEGER NOT NULL CHECK (total_rupees > 0),
  eta_minutes INTEGER NOT NULL CHECK (eta_minutes > 0),
  delivery_city TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  delivery_lat DOUBLE PRECISION,
  delivery_lng DOUBLE PRECISION,
  confirmation_id_hash TEXT NOT NULL,
  second_confirmation_id_hash TEXT,
  safety_passport_snapshot JSONB NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT true,
  manual_stage_override TEXT CHECK (manual_stage_override IS NULL OR manual_stage_override IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  placed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  dish_id TEXT NOT NULL REFERENCES public.dishes(id),
  dish_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_rupees INTEGER NOT NULL CHECK (unit_price_rupees > 0),
  line_total_rupees INTEGER NOT NULL CHECK (line_total_rupees > 0),
  veg_type TEXT NOT NULL,
  jain_friendly BOOLEAN NOT NULL,
  spice_level SMALLINT NOT NULL,
  allergens TEXT[] NOT NULL DEFAULT '{}',
  prep_minutes INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS public.order_status_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  note TEXT NOT NULL DEFAULT '',
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (order_id, status)
);

CREATE INDEX IF NOT EXISTS idx_orders_user_created ON public.orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_status_events_order_id ON public.order_status_events (order_id, occurred_at ASC);

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_events ENABLE ROW LEVEL SECURITY;

-- Authenticated clients can only read own orders/items/events; mutations go through backend guardrails/RPCs.
DROP POLICY IF EXISTS orders_own_all ON public.orders;
DROP POLICY IF EXISTS orders_select_own ON public.orders;
CREATE POLICY orders_select_own ON public.orders
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS order_items_own_select ON public.order_items;
CREATE POLICY order_items_own_select ON public.order_items
  FOR SELECT USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()));

DROP POLICY IF EXISTS order_items_own_insert ON public.order_items;

DROP POLICY IF EXISTS order_status_events_own_all ON public.order_status_events;
DROP POLICY IF EXISTS order_status_events_select_own ON public.order_status_events;
CREATE POLICY order_status_events_select_own ON public.order_status_events
  FOR SELECT USING (auth.uid() = user_id);

-- ============================================================================
-- 7. CONVERSATIONS, MESSAGES & AUDIT LOGS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New Genie Order',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL DEFAULT '',
  parts JSONB NOT NULL DEFAULT '[]'::jsonb,
  tool_trace JSONB NOT NULL DEFAULT '[]'::jsonb,
  model TEXT,
  token_usage JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tool_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('mcp', 'agent', 'web')),
  tool_name TEXT NOT NULL,
  status TEXT NOT NULL,
  error_code TEXT,
  guardrail_flags TEXT[] NOT NULL DEFAULT '{}',
  latency_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_updated ON public.conversations (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON public.messages (conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_tool_audit_logs_user_created ON public.tool_audit_logs (user_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_conversations_updated_at ON public.conversations;
CREATE TRIGGER trg_conversations_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tool_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS conversations_own_all ON public.conversations;
CREATE POLICY conversations_own_all ON public.conversations
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS messages_own_all ON public.messages;
CREATE POLICY messages_own_all ON public.messages
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Audit logs are read-only for authenticated owners; server writes via service_role.
DROP POLICY IF EXISTS tool_audit_logs_own_all ON public.tool_audit_logs;
DROP POLICY IF EXISTS tool_audit_logs_select_own ON public.tool_audit_logs;
CREATE POLICY tool_audit_logs_select_own ON public.tool_audit_logs
  FOR SELECT USING (auth.uid() = user_id);

-- Service-role-only abuse protection table for /api/eval/token
CREATE TABLE IF NOT EXISTS public.eval_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  request_count INTEGER NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.eval_rate_limits ENABLE ROW LEVEL SECURITY;
-- No public/authenticated policies: strictly accessible via service_role only.

CREATE OR REPLACE FUNCTION public.check_and_increment_rate_limit(
  p_bucket_key TEXT,
  p_max_requests INTEGER,
  p_window_seconds INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_count INTEGER;
  v_window_start TIMESTAMPTZ;
BEGIN
  INSERT INTO public.eval_rate_limits (bucket_key, request_count, window_start)
  VALUES (p_bucket_key, 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    request_count = CASE
      WHEN public.eval_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now THEN 1
      ELSE LEAST(public.eval_rate_limits.request_count + 1, p_max_requests + 1)
    END,
    window_start = CASE
      WHEN public.eval_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now THEN v_now
      ELSE public.eval_rate_limits.window_start
    END
  RETURNING request_count, window_start INTO v_count, v_window_start;

  RETURN jsonb_build_object(
    'allowed', v_count <= p_max_requests,
    'remaining', GREATEST(0, p_max_requests - v_count),
    'reset_at', v_window_start + make_interval(secs => p_window_seconds)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_increment_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_increment_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

-- ============================================================================
-- 8. ATOMIC ORDER PLACEMENT & SECOND-STAGE CONFIRMATION RPC
-- ============================================================================

DROP FUNCTION IF EXISTS public.place_order_atomic(
  TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, SMALLINT, INTEGER, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION
);

CREATE OR REPLACE FUNCTION public.place_order_atomic(
  p_user_id UUID,
  p_order_id TEXT,
  p_token_hash TEXT,
  p_cart_version INTEGER,
  p_cart_hash TEXT,
  p_preferences_hash TEXT,
  p_passport_signature TEXT,
  p_expected_stage SMALLINT,
  p_eta_minutes INTEGER,
  p_delivery_city TEXT,
  p_delivery_address TEXT,
  p_delivery_lat DOUBLE PRECISION,
  p_delivery_lng DOUBLE PRECISION
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_user_id UUID := COALESCE(p_user_id, auth.uid());
  v_cart public.carts%ROWTYPE;
  v_restaurant public.restaurants%ROWTYPE;
  v_conf public.order_confirmations%ROWTYPE;
  v_parent_conf public.order_confirmations%ROWTYPE;
  v_computed_subtotal INTEGER := 0;
  v_item_count INTEGER := 0;
  v_mismatched_items INTEGER := 0;
  v_parent_hash TEXT := NULL;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'AUTH_REQUIRED', 'message', 'Authentication required.');
  END IF;

  -- Lock user cart row to prevent concurrent duplicate orders
  SELECT * INTO v_cart
  FROM public.carts
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND OR v_cart.restaurant_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'INVALID_INPUT', 'message', 'Cart is empty.');
  END IF;

  -- Reject any cross-restaurant items in cart
  SELECT COUNT(*) INTO v_mismatched_items
  FROM public.cart_items ci
  JOIN public.dishes d ON d.id = ci.dish_id
  WHERE ci.cart_id = v_cart.id
    AND d.restaurant_id <> v_cart.restaurant_id;

  IF v_mismatched_items > 0 THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'CART_CHANGED', 'message', 'Cart contains dishes from multiple restaurants.');
  END IF;

  -- Verify live item count and backend total strictly from dishes table
  SELECT COUNT(*), COALESCE(SUM(ci.quantity * d.price), 0)
  INTO v_item_count, v_computed_subtotal
  FROM public.cart_items ci
  JOIN public.dishes d ON d.id = ci.dish_id
  WHERE ci.cart_id = v_cart.id
    AND d.restaurant_id = v_cart.restaurant_id;

  IF v_item_count = 0 OR v_computed_subtotal <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'INVALID_INPUT', 'message', 'Cart has no items.');
  END IF;

  -- Verify restaurant is open and matches delivery city
  SELECT * INTO v_restaurant
  FROM public.restaurants
  WHERE id = v_cart.restaurant_id;

  IF NOT FOUND OR NOT v_restaurant.is_open THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'RESTAURANT_CLOSED', 'message', 'Restaurant is closed and cannot accept orders.');
  END IF;

  IF v_restaurant.city <> p_delivery_city THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'CART_CHANGED', 'message', 'Delivery city changed or does not match restaurant city.');
  END IF;

  -- Check cart version/hash before checking/consuming confirmation token
  IF v_cart.cart_version <> p_cart_version OR v_cart.canonical_hash <> p_cart_hash THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'CART_CHANGED', 'message', 'Cart changed after order preview. Please preview again.');
  END IF;

  -- Lock confirmation row FIRST and validate EVERY precondition BEFORE marking it consumed
  SELECT * INTO v_conf
  FROM public.order_confirmations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND OR v_conf.user_id <> v_user_id THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'INVALID_CONFIRMATION', 'message', 'Invalid confirmation ID.');
  END IF;

  IF v_conf.status = 'invalidated'
     OR v_conf.cart_id <> v_cart.id
     OR v_conf.cart_version <> p_cart_version
     OR v_conf.cart_hash <> p_cart_hash
     OR v_conf.preferences_hash <> p_preferences_hash
     OR v_conf.passport_signature <> p_passport_signature THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'CART_CHANGED', 'message', 'Cart or preferences changed since preview. Please preview again.');
  END IF;

  IF v_conf.expires_at <= now() OR v_conf.status = 'expired' THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'CONFIRMATION_EXPIRED', 'message', 'Confirmation expired. Please preview again.');
  END IF;

  IF v_conf.status <> 'pending' OR v_conf.stage <> p_expected_stage THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'INVALID_CONFIRMATION', 'message', 'Confirmation already used or wrong confirmation stage.');
  END IF;

  -- Verify computed total matches confirmation snapshot (prevents price tampering) BEFORE consuming
  IF v_computed_subtotal <> v_conf.total_rupees THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'CART_CHANGED', 'message', 'Dish prices changed since preview.');
  END IF;

  -- Enforce > ₹2,000 high-value stage rule inside DB BEFORE consuming
  IF v_computed_subtotal > 2000 AND v_conf.stage <> 2 THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'INVALID_CONFIRMATION', 'message', 'Orders above ₹2,000 require Stage-2 confirmation.');
  END IF;

  -- Verify Stage-2 parent confirmation linkage & hashes when placing > ₹2,000 orders
  IF v_conf.stage = 2 THEN
    IF v_conf.parent_confirmation_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error_code', 'INVALID_CONFIRMATION', 'message', 'Stage-2 confirmation is missing Stage-1 parent linkage.');
    END IF;
    SELECT * INTO v_parent_conf
    FROM public.order_confirmations
    WHERE id = v_conf.parent_confirmation_id;

    IF NOT FOUND
       OR v_parent_conf.user_id <> v_user_id
       OR v_parent_conf.cart_id <> v_cart.id
       OR v_parent_conf.stage <> 1
       OR v_parent_conf.status <> 'consumed'
       OR v_parent_conf.cart_hash <> v_conf.cart_hash
       OR v_parent_conf.preferences_hash <> v_conf.preferences_hash THEN
      RETURN jsonb_build_object('ok', false, 'error_code', 'INVALID_CONFIRMATION', 'message', 'Stage-2 confirmation parent verification failed.');
    END IF;
    v_parent_hash := v_parent_conf.token_hash;
  END IF;

  -- Consume single-use token only after all checks pass
  UPDATE public.order_confirmations
  SET status = 'consumed', consumed_at = now()
  WHERE id = v_conf.id;

  -- Create simulated order
  INSERT INTO public.orders (
    id,
    user_id,
    restaurant_id,
    restaurant_name,
    status,
    subtotal_rupees,
    delivery_fee_rupees,
    total_rupees,
    eta_minutes,
    delivery_city,
    delivery_address,
    delivery_lat,
    delivery_lng,
    confirmation_id_hash,
    second_confirmation_id_hash,
    safety_passport_snapshot,
    is_simulated
  ) VALUES (
    p_order_id,
    v_user_id,
    v_restaurant.id,
    v_restaurant.name,
    'PLACED',
    v_computed_subtotal,
    0,
    v_computed_subtotal,
    p_eta_minutes,
    p_delivery_city,
    p_delivery_address,
    p_delivery_lat,
    p_delivery_lng,
    COALESCE(v_parent_hash, v_conf.token_hash),
    CASE WHEN v_conf.stage = 2 THEN v_conf.token_hash ELSE NULL END,
    v_conf.passport_snapshot,
    true
  );

  -- Snapshot immutable order items from authoritative dishes rows
  INSERT INTO public.order_items (
    order_id, dish_id, dish_name, quantity, unit_price_rupees, line_total_rupees,
    veg_type, jain_friendly, spice_level, allergens, prep_minutes
  )
  SELECT
    p_order_id,
    d.id,
    d.name,
    ci.quantity,
    d.price,
    ci.quantity * d.price,
    d.veg_type,
    d.jain_friendly,
    d.spice_level,
    d.allergens,
    d.prep_minutes
  FROM public.cart_items ci
  JOIN public.dishes d ON d.id = ci.dish_id
  WHERE ci.cart_id = v_cart.id
    AND d.restaurant_id = v_cart.restaurant_id;

  -- Record initial PLACED status event
  INSERT INTO public.order_status_events (order_id, user_id, status, note)
  VALUES (p_order_id, v_user_id, 'PLACED', 'Simulated order placed after Safety Passport verification.');

  -- Clear cart and invalidate any remaining tokens
  DELETE FROM public.cart_items WHERE cart_id = v_cart.id;

  UPDATE public.carts
  SET restaurant_id = NULL,
      active_budget_rupees = NULL,
      cart_version = cart_version + 1,
      canonical_hash = ''
  WHERE id = v_cart.id;

  UPDATE public.order_confirmations
  SET status = 'invalidated'
  WHERE cart_id = v_cart.id
    AND status = 'pending';

  RETURN jsonb_build_object(
    'ok', true,
    'order_id', p_order_id,
    'status', 'PLACED',
    'total_rupees', v_computed_subtotal
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_order_atomic(
  UUID, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, SMALLINT, INTEGER, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order_atomic(
  UUID, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, SMALLINT, INTEGER, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION
) TO service_role;
