import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import type {
  CartItemRow,
  CartRow,
  DishRow,
  OrderConfirmationRow,
  OrderItemRow,
  OrderRow,
  OrderStatusEventRow,
  ProfileRow,
  RestaurantRow,
} from './types';

interface LocalConversationRow {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

interface LocalAuthUserRecord {
  id: string;
  email: string;
  passwordHash: string;
  user_metadata: Record<string, unknown>;
  created_at: string;
}

interface LocalToolAuditLogRow {
  id: string;
  user_id: string;
  source: string;
  tool_name: string;
  status: string;
  error_code: string | null;
  guardrail_flags: string[];
  latency_ms: number | null;
  created_at: string;
}

interface LocalMessageRow {
  id: string;
  conversation_id: string;
  user_id: string;
  role: 'user' | 'assistant';
  content: string;
  parts: unknown[];
  tool_trace: unknown[];
  model: string | null;
  token_usage: Record<string, unknown> | null;
  created_at: string;
}

interface LocalRateLimitRow {
  bucket_key: string;
  request_count: number;
  window_start: string;
}

interface LocalPreviewStoreData {
  users: LocalAuthUserRecord[];
  profiles: ProfileRow[];
  carts: CartRow[];
  cart_items: CartItemRow[];
  order_confirmations: OrderConfirmationRow[];
  orders: OrderRow[];
  order_items: OrderItemRow[];
  order_status_events: OrderStatusEventRow[];
  conversations: LocalConversationRow[];
  messages: LocalMessageRow[];
  tool_audit_logs: LocalToolAuditLogRow[];
  eval_rate_limits: LocalRateLimitRow[];
}

export const LOCAL_DEMO_USER = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'omprakash@twiggy-local.test',
  password: 'twiggy-local-demo',
  name: 'Omprakash',
  city: 'Pune' as const,
  diet: 'veg' as const,
  allergens: ['peanut'],
  default_budget: 500,
  delivery_address: 'FC Road, Pune',
};

export const LOCAL_SESSION_COOKIE_NAME = 'twiggy-local-session';

const PREVIEW_DIR = path.resolve(process.cwd(), '.local-preview');
const STORE_PATH = path.join(PREVIEW_DIR, 'store.json');

interface GlobalPreviewCache {
  __twiggyCatalog?: { restaurants: RestaurantRow[]; dishes: DishRow[] };
}

const g = globalThis as unknown as GlobalPreviewCache;

function loadOriginalCatalog(): { restaurants: RestaurantRow[]; dishes: DishRow[] } {
  if (g.__twiggyCatalog) return g.__twiggyCatalog;
  const dataDir = path.resolve(process.cwd(), 'data');
  const restaurants = JSON.parse(
    readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8')
  ) as RestaurantRow[];
  const dishes = JSON.parse(
    readFileSync(path.join(dataDir, 'dishes.json'), 'utf8')
  ) as DishRow[];
  g.__twiggyCatalog = { restaurants, dishes };
  return g.__twiggyCatalog;
}

function hashPassword(password: string): string {
  return createHash('sha256').update(`twiggy-local:${password}`).digest('hex');
}

function getLocalTokenSecret(): string {
  return (
    process.env.CONFIRMATION_HMAC_SECRET ??
    'twiggy-genie-local-preview-signing-key-dev-only'
  );
}

export function createLocalAccessToken(userId: string, email: string, ttlSeconds = 3600): string {
  const payload = {
    sub: userId,
    email,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getLocalTokenSecret()).update(encoded).digest('hex');
  return `tg_local_${encoded}.${sig}`;
}

export function verifyLocalAccessToken(token: string): { userId: string; email: string } | null {
  if (!token.startsWith('tg_local_')) return null;
  const body = token.slice('tg_local_'.length);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = body.slice(0, dotIdx);
  const sig = body.slice(dotIdx + 1);
  const expected = createHmac('sha256', getLocalTokenSecret()).update(encoded).digest('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      sub?: string;
      email?: string;
      exp?: number;
    };
    if (!parsed.sub || !parsed.email || typeof parsed.exp !== 'number') return null;
    if (Math.floor(Date.now() / 1000) >= parsed.exp) return null;
    return { userId: parsed.sub, email: parsed.email };
  } catch {
    return null;
  }
}

export function createDefaultLocalStore(): LocalPreviewStoreData {
  const nowIso = new Date().toISOString();
  return {
    users: [
      {
        id: LOCAL_DEMO_USER.id,
        email: LOCAL_DEMO_USER.email,
        passwordHash: hashPassword(LOCAL_DEMO_USER.password),
        user_metadata: {
          name: LOCAL_DEMO_USER.name,
          city: LOCAL_DEMO_USER.city,
          diet: LOCAL_DEMO_USER.diet,
          is_eval: false,
        },
        created_at: nowIso,
      },
    ],
    profiles: [
      {
        user_id: LOCAL_DEMO_USER.id,
        name: LOCAL_DEMO_USER.name,
        email: LOCAL_DEMO_USER.email,
        delivery_address: LOCAL_DEMO_USER.delivery_address,
        city: LOCAL_DEMO_USER.city,
        diet: LOCAL_DEMO_USER.diet,
        allergens: [...LOCAL_DEMO_USER.allergens],
        default_budget: LOCAL_DEMO_USER.default_budget,
        max_eta_minutes: null,
        spice_min: null,
        spice_max: null,
        delivery_lat: null,
        delivery_lng: null,
        is_eval: false,
        created_at: nowIso,
        updated_at: nowIso,
      },
    ],
    carts: [],
    cart_items: [],
    order_confirmations: [],
    orders: [],
    order_items: [],
    order_status_events: [],
    conversations: [],
    messages: [],
    tool_audit_logs: [],
    eval_rate_limits: [],
  };
}

function readStore(): LocalPreviewStoreData {
  if (!existsSync(PREVIEW_DIR)) {
    mkdirSync(PREVIEW_DIR, { recursive: true });
  }
  if (!existsSync(STORE_PATH)) {
    const initial = createDefaultLocalStore();
    writeStore(initial);
    return initial;
  }
  try {
    const raw = JSON.parse(readFileSync(STORE_PATH, 'utf8')) as LocalPreviewStoreData;
    return raw;
  } catch {
    const initial = createDefaultLocalStore();
    writeStore(initial);
    return initial;
  }
}

function writeStore(store: LocalPreviewStoreData): void {
  if (!existsSync(PREVIEW_DIR)) {
    mkdirSync(PREVIEW_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(store, null, 2), { mode: 0o600 });
  renameSync(tmpPath, STORE_PATH);
}

export function resetLocalPreviewStore(): void {
  writeStore(createDefaultLocalStore());
}

export function toSupabaseUser(record: LocalAuthUserRecord): User {
  return {
    id: record.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: record.email,
    email_confirmed_at: record.created_at,
    phone: '',
    confirmed_at: record.created_at,
    last_sign_in_at: record.created_at,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: record.user_metadata,
    identities: [],
    created_at: record.created_at,
    updated_at: record.created_at,
  };
}

export function findLocalUserById(userId: string): LocalAuthUserRecord | null {
  const store = readStore();
  return store.users.find((u) => u.id === userId) ?? null;
}

export function signInLocalUser(
  email: string,
  password: string
): { user: User; token: string } | { error: string } {
  const store = readStore();
  const cleanEmail = email.trim().toLowerCase();
  const record = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!record || record.passwordHash !== hashPassword(password)) {
    return { error: 'Invalid email or password.' };
  }
  return {
    user: toSupabaseUser(record),
    token: createLocalAccessToken(record.id, record.email),
  };
}

export function signUpLocalUser(params: {
  email: string;
  password: string;
  name?: string;
  city?: ProfileRow['city'];
  diet?: ProfileRow['diet'];
  allergens?: string[];
  default_budget?: number | null;
  delivery_address?: string;
  is_eval?: boolean;
}): { user: User; token: string } | { error: string } {
  const store = readStore();
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanEmail || !params.password || params.password.length < 6) {
    return { error: 'Provide a valid email and a password of at least 6 characters.' };
  }
  if (store.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
    return { error: 'An account with this email already exists in local preview.' };
  }

  const nowIso = new Date().toISOString();
  const id = randomUUID();
  const city = params.city ?? 'Bengaluru';
  const diet = params.diet ?? 'veg';
  const name = params.name?.trim() || cleanEmail.split('@')[0] || 'User';

  const record: LocalAuthUserRecord = {
    id,
    email: cleanEmail,
    passwordHash: hashPassword(params.password),
    user_metadata: {
      name,
      city,
      diet,
      is_eval: Boolean(params.is_eval),
    },
    created_at: nowIso,
  };
  store.users.push(record);
  store.profiles.push({
    user_id: id,
    name,
    email: cleanEmail,
    delivery_address: params.delivery_address ?? `${city} City Center`,
    city,
    diet,
    allergens: params.allergens ?? [],
    default_budget: params.default_budget ?? null,
    max_eta_minutes: null,
    spice_min: null,
    spice_max: null,
    delivery_lat: null,
    delivery_lng: null,
    is_eval: false,
    created_at: nowIso,
    updated_at: nowIso,
  });
  writeStore(store);

  return {
    user: toSupabaseUser(record),
    token: createLocalAccessToken(record.id, record.email),
  };
}

type TableName = keyof LocalPreviewStoreData | 'restaurants' | 'dishes';

const SELECT_ONLY_TABLES_FOR_AUTH = new Set<string>([
  'restaurants',
  'dishes',
  'carts',
  'cart_items',
  'order_confirmations',
  'orders',
  'order_items',
  'order_status_events',
  'tool_audit_logs',
]);

class LocalQueryBuilder {
  private readonly table: TableName;
  private readonly role: 'anon' | 'authenticated' | 'service_role';
  private readonly userId: string | null;
  private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private selectOpts: { count?: string; head?: boolean } | undefined;
  private payload: unknown = null;
  private upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } | undefined;
  private filters: Array<(row: Record<string, unknown>) => boolean> = [];
  private orderBy: { col: string; ascending: boolean } | null = null;
  private maxLimit: number | null = null;
  private mode: 'many' | 'single' | 'maybeSingle' = 'many';
  private returnSelect = false;

  constructor(
    table: TableName,
    role: 'anon' | 'authenticated' | 'service_role',
    userId: string | null
  ) {
    this.table = table;
    this.role = role;
    this.userId = userId;
  }

  select(_cols?: string, options?: { count?: string; head?: boolean }) {
    if (this.op !== 'select') {
      this.returnSelect = true;
    } else {
      this.selectOpts = options;
    }
    return this;
  }

  insert(values: unknown) {
    this.op = 'insert';
    this.payload = values;
    return this;
  }

  update(values: Record<string, unknown>) {
    this.op = 'update';
    this.payload = values;
    return this;
  }

  upsert(values: unknown, options?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = 'upsert';
    this.payload = values;
    this.upsertOpts = options;
    return this;
  }

  delete() {
    this.op = 'delete';
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push((row) => row[col] === val);
    return this;
  }

  neq(col: string, val: unknown) {
    this.filters.push((row) => row[col] !== val);
    return this;
  }

  gt(col: string, val: unknown) {
    this.filters.push((row) => {
      const rv = row[col];
      if (typeof rv === 'string' && typeof val === 'string') return rv > val;
      return Number(rv) > Number(val);
    });
    return this;
  }

  in(col: string, vals: unknown[]) {
    const set = new Set(vals);
    this.filters.push((row) => set.has(row[col]));
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy = { col, ascending: opts?.ascending ?? true };
    return this;
  }

  limit(n: number) {
    this.maxLimit = n;
    return this;
  }

  single() {
    this.mode = 'single';
    return this.execute();
  }

  maybeSingle() {
    this.mode = 'maybeSingle';
    return this.execute();
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: { data: unknown; error: { message: string } | null; count?: number }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private getRlsFilter(store: LocalPreviewStoreData): (row: Record<string, unknown>) => boolean {
    if (this.role === 'service_role') return () => true;
    if (this.table === 'restaurants' || this.table === 'dishes') return () => true;
    if (this.table === 'eval_rate_limits') return () => false;
    if (!this.userId) return () => false;

    if (this.table === 'cart_items') {
      const ownedCartIds = new Set(
        store.carts.filter((c) => c.user_id === this.userId).map((c) => c.id)
      );
      return (row) => ownedCartIds.has(String(row.cart_id));
    }

    if (this.table === 'order_items') {
      const ownedOrderIds = new Set(
        store.orders.filter((o) => o.user_id === this.userId).map((o) => o.id)
      );
      return (row) => ownedOrderIds.has(String(row.order_id));
    }

    return (row) => row.user_id === this.userId;
  }

  private formatResult(rows: Record<string, unknown>[], totalCount?: number) {
    if (this.selectOpts?.head) {
      return { data: null, error: null, count: totalCount ?? rows.length };
    }
    if (this.mode === 'single') {
      if (rows.length !== 1) {
        return {
          data: null,
          error: { message: rows.length === 0 ? 'Row not found' : 'Multiple rows returned' },
        };
      }
      return { data: rows[0], error: null };
    }
    if (this.mode === 'maybeSingle') {
      return { data: rows[0] ?? null, error: null };
    }
    return { data: rows, error: null, count: totalCount ?? rows.length };
  }

  private async execute(): Promise<{
    data: unknown;
    error: { message: string } | null;
    count?: number;
  }> {
    if (this.op !== 'select') {
      if (this.role !== 'service_role' && SELECT_ONLY_TABLES_FOR_AUTH.has(this.table)) {
        return {
          data: null,
          error: { message: `new row violates row-level security policy for table "${this.table}"` },
        };
      }
      if (this.table === 'eval_rate_limits' && this.role !== 'service_role') {
        return { data: null, error: { message: 'permission denied for table eval_rate_limits' } };
      }
    }

    const catalog = loadOriginalCatalog();
    const store = readStore();
    const rlsCheck = this.getRlsFilter(store);

    const readRows = (): Record<string, unknown>[] => {
      const src =
        this.table === 'restaurants'
          ? (catalog.restaurants as unknown as Record<string, unknown>[])
          : this.table === 'dishes'
            ? (catalog.dishes as unknown as Record<string, unknown>[])
            : (store[this.table] as unknown as Record<string, unknown>[]);
      return src;
    };

    const matchAll = (row: Record<string, unknown>) =>
      rlsCheck(row) && this.filters.every((fn) => fn(row));

    if (this.op === 'select') {
      let rows = readRows().filter(matchAll).map((r) => structuredClone(r));
      if (this.orderBy) {
        const { col, ascending } = this.orderBy;
        rows.sort((a, b) => {
          const av = a[col];
          const bv = b[col];
          let cmp = 0;
          if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv;
          else cmp = String(av ?? '').localeCompare(String(bv ?? ''));
          return ascending ? cmp : -cmp;
        });
      }
      const total = rows.length;
      if (this.maxLimit !== null) {
        rows = rows.slice(0, this.maxLimit);
      }
      return this.formatResult(rows, total);
    }

    if (this.table === 'restaurants' || this.table === 'dishes') {
      return { data: null, error: { message: 'Catalog tables are read-only' } };
    }

    const targetList = store[this.table] as unknown as Record<string, unknown>[];
    const nowIso = new Date().toISOString();

    if (this.op === 'insert' || this.op === 'upsert') {
      const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Record<
        string,
        unknown
      >[];
      const conflictCols = this.upsertOpts?.onConflict
        ? this.upsertOpts.onConflict.split(',').map((s) => s.trim())
        : [];
      const affected: Record<string, unknown>[] = [];

      for (const rawItem of incoming) {
        const item = structuredClone(rawItem);
        if (this.table === 'profiles' && this.role === 'authenticated') {
          if (item.user_id !== this.userId || item.is_eval === true) {
            return { data: null, error: { message: 'new row violates row-level security policy for profiles' } };
          }
        }
        if (
          (this.table === 'conversations' || this.table === 'messages') &&
          this.role === 'authenticated' &&
          item.user_id !== this.userId
        ) {
          return { data: null, error: { message: `new row violates row-level security policy for "${this.table}"` } };
        }

        if (!item.id && this.table !== 'profiles' && this.table !== 'eval_rate_limits') {
          item.id = randomUUID();
        }
        if (!item.created_at) item.created_at = nowIso;
        if (!item.updated_at && (this.table === 'profiles' || this.table === 'carts' || this.table === 'cart_items' || this.table === 'conversations')) {
          item.updated_at = nowIso;
        }
        if (this.table === 'carts') {
          if (item.active_budget_rupees === undefined) item.active_budget_rupees = null;
        }
        if (this.table === 'messages') {
          if (!Array.isArray(item.parts)) item.parts = [];
          if (!Array.isArray(item.tool_trace)) item.tool_trace = [];
        }

        const existingIdx =
          conflictCols.length > 0
            ? targetList.findIndex((row) => conflictCols.every((c) => row[c] === item[c]))
            : this.table === 'profiles' && this.op === 'upsert'
              ? targetList.findIndex((row) => row.user_id === item.user_id)
              : -1;

        if (existingIdx >= 0) {
          if (this.upsertOpts?.ignoreDuplicates) {
            affected.push(structuredClone(targetList[existingIdx]!));
          } else {
            const merged = { ...targetList[existingIdx], ...item, updated_at: nowIso };
            targetList[existingIdx] = merged;
            affected.push(structuredClone(merged));
          }
        } else {
          targetList.push(item);
          affected.push(structuredClone(item));
        }
      }

      writeStore(store);
      return this.returnSelect
        ? this.formatResult(affected)
        : { data: null, error: null };
    }

    if (this.op === 'update') {
      const updates = structuredClone(this.payload as Record<string, unknown>);
      if (this.table === 'profiles' && this.role === 'authenticated') {
        if ('is_eval' in updates || 'user_id' in updates || 'email' in updates) {
          return { data: null, error: { message: 'Cannot mutate protected profile columns directly' } };
        }
      }

      const updatedRows: Record<string, unknown>[] = [];
      for (let i = 0; i < targetList.length; i += 1) {
        const row = targetList[i]!;
        if (matchAll(row)) {
          const next = { ...row, ...updates, updated_at: nowIso };
          targetList[i] = next;
          updatedRows.push(structuredClone(next));
        }
      }
      writeStore(store);
      return this.returnSelect
        ? this.formatResult(updatedRows)
        : { data: null, error: null };
    }

    // Delete
    const kept: Record<string, unknown>[] = [];
    const deleted: Record<string, unknown>[] = [];
    for (const row of targetList) {
      if (matchAll(row)) deleted.push(row);
      else kept.push(row);
    }
    (store[this.table] as unknown as Record<string, unknown>[]) = kept;
    writeStore(store);
    return this.returnSelect ? this.formatResult(deleted) : { data: null, error: null };
  }
}

function executeLocalRpc(
  fnName: string,
  params: Record<string, unknown>,
  role: 'anon' | 'authenticated' | 'service_role'
): { data: unknown; error: { message: string } | null } {
  if (role !== 'service_role') {
    return {
      data: null,
      error: { message: `permission denied for function ${fnName}` },
    };
  }

  const store = readStore();
  const catalog = loadOriginalCatalog();

  if (fnName === 'check_and_increment_rate_limit') {
    const bucketKey = String(params.p_bucket_key ?? '');
    const maxRequests = Number(params.p_max_requests ?? 60);
    const windowSeconds = Number(params.p_window_seconds ?? 60);
    const nowMs = Date.now();
    const existing = store.eval_rate_limits.find((b) => b.bucket_key === bucketKey);
    if (!existing) {
      const row: LocalRateLimitRow = {
        bucket_key: bucketKey,
        request_count: 1,
        window_start: new Date(nowMs).toISOString(),
      };
      store.eval_rate_limits.push(row);
      writeStore(store);
      return {
        data: {
          allowed: true,
          remaining: Math.max(0, maxRequests - 1),
          reset_at: new Date(nowMs + windowSeconds * 1000).toISOString(),
        },
        error: null,
      };
    }

    const startMs = Date.parse(existing.window_start);
    if (Number.isNaN(startMs) || nowMs - startMs >= windowSeconds * 1000) {
      existing.request_count = 1;
      existing.window_start = new Date(nowMs).toISOString();
      writeStore(store);
      return {
        data: {
          allowed: true,
          remaining: Math.max(0, maxRequests - 1),
          reset_at: new Date(nowMs + windowSeconds * 1000).toISOString(),
        },
        error: null,
      };
    }

    existing.request_count = Math.min(existing.request_count + 1, maxRequests + 1);
    writeStore(store);
    return {
      data: {
        allowed: existing.request_count <= maxRequests,
        remaining: Math.max(0, maxRequests - existing.request_count),
        reset_at: new Date(startMs + windowSeconds * 1000).toISOString(),
      },
      error: null,
    };
  }

  if (fnName === 'place_order_atomic') {
    const userId = String(params.p_user_id ?? '');
    if (!userId) {
      return { data: { ok: false, error_code: 'AUTH_REQUIRED', message: 'Authentication required.' }, error: null };
    }
    const cart = store.carts.find((c) => c.user_id === userId);
    if (!cart || !cart.restaurant_id) {
      return { data: { ok: false, error_code: 'INVALID_INPUT', message: 'Cart is empty.' }, error: null };
    }

    const items = store.cart_items.filter((i) => i.cart_id === cart.id);
    if (items.length === 0) {
      return { data: { ok: false, error_code: 'INVALID_INPUT', message: 'Cart has no items.' }, error: null };
    }

    const dishMap = new Map(catalog.dishes.map((d) => [d.id, d]));
    let subtotal = 0;
    for (const ci of items) {
      const d = dishMap.get(ci.dish_id);
      if (!d || d.restaurant_id !== cart.restaurant_id) {
        return { data: { ok: false, error_code: 'CART_CHANGED', message: 'Cart contains invalid dishes.' }, error: null };
      }
      subtotal += ci.quantity * d.price;
    }

    const rest = catalog.restaurants.find((r) => r.id === cart.restaurant_id);
    if (!rest || !rest.is_open) {
      return { data: { ok: false, error_code: 'RESTAURANT_CLOSED', message: 'Restaurant is closed.' }, error: null };
    }
    if (rest.city !== String(params.p_delivery_city ?? '')) {
      return { data: { ok: false, error_code: 'CART_CHANGED', message: 'Delivery city changed.' }, error: null };
    }

    const pVersion = Number(params.p_cart_version);
    const pCartHash = String(params.p_cart_hash ?? '');
    const pPrefHash = String(params.p_preferences_hash ?? '');
    const pSig = String(params.p_passport_signature ?? '');
    const pStage = Number(params.p_expected_stage);
    const pTokenHash = String(params.p_token_hash ?? '');

    if (cart.cart_version !== pVersion || cart.canonical_hash !== pCartHash) {
      return { data: { ok: false, error_code: 'CART_CHANGED', message: 'Cart changed after order preview.' }, error: null };
    }

    const conf = store.order_confirmations.find((c) => c.token_hash === pTokenHash);
    if (!conf || conf.user_id !== userId) {
      return { data: { ok: false, error_code: 'INVALID_CONFIRMATION', message: 'Invalid confirmation ID.' }, error: null };
    }
    if (
      conf.status === 'invalidated' ||
      conf.cart_id !== cart.id ||
      conf.cart_version !== pVersion ||
      conf.cart_hash !== pCartHash ||
      conf.preferences_hash !== pPrefHash ||
      conf.passport_signature !== pSig
    ) {
      return { data: { ok: false, error_code: 'CART_CHANGED', message: 'Cart or preferences changed since preview.' }, error: null };
    }
    if (Date.parse(conf.expires_at) <= Date.now() || conf.status === 'expired') {
      return { data: { ok: false, error_code: 'CONFIRMATION_EXPIRED', message: 'Confirmation expired.' }, error: null };
    }
    if (conf.status !== 'pending' || conf.stage !== pStage) {
      return { data: { ok: false, error_code: 'INVALID_CONFIRMATION', message: 'Confirmation already used or wrong stage.' }, error: null };
    }
    if (subtotal !== conf.total_rupees) {
      return { data: { ok: false, error_code: 'CART_CHANGED', message: 'Dish prices changed since preview.' }, error: null };
    }
    if (subtotal > 2000 && conf.stage !== 2) {
      return { data: { ok: false, error_code: 'INVALID_CONFIRMATION', message: 'Orders above ₹2,000 require Stage-2 confirmation.' }, error: null };
    }

    let parentHash: string | null = null;
    if (conf.stage === 2) {
      const parent = conf.parent_confirmation_id
        ? store.order_confirmations.find((p) => p.id === conf.parent_confirmation_id)
        : null;
      if (
        !parent ||
        parent.user_id !== userId ||
        parent.cart_id !== cart.id ||
        parent.stage !== 1 ||
        parent.status !== 'consumed' ||
        parent.cart_hash !== conf.cart_hash ||
        parent.preferences_hash !== conf.preferences_hash
      ) {
        return { data: { ok: false, error_code: 'INVALID_CONFIRMATION', message: 'Stage-2 parent verification failed.' }, error: null };
      }
      parentHash = parent.token_hash;
    }

    const nowIso = new Date().toISOString();
    conf.status = 'consumed';
    conf.consumed_at = nowIso;

    const orderId = String(params.p_order_id);
    store.orders.push({
      id: orderId,
      user_id: userId,
      restaurant_id: rest.id,
      restaurant_name: rest.name,
      status: 'PLACED',
      subtotal_rupees: subtotal,
      delivery_fee_rupees: 0,
      total_rupees: subtotal,
      eta_minutes: Number(params.p_eta_minutes ?? 25),
      delivery_city: String(params.p_delivery_city) as ProfileRow['city'],
      delivery_address: String(params.p_delivery_address ?? ''),
      delivery_lat: (params.p_delivery_lat as number | null) ?? null,
      delivery_lng: (params.p_delivery_lng as number | null) ?? null,
      confirmation_id_hash: parentHash ?? conf.token_hash,
      second_confirmation_id_hash: conf.stage === 2 ? conf.token_hash : null,
      safety_passport_snapshot: conf.passport_snapshot,
      is_simulated: true,
      manual_stage_override: null,
      placed_at: nowIso,
      cancelled_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    });

    for (const ci of items) {
      const d = dishMap.get(ci.dish_id)!;
      store.order_items.push({
        id: randomUUID(),
        order_id: orderId,
        dish_id: d.id,
        dish_name: d.name,
        quantity: ci.quantity,
        unit_price_rupees: d.price,
        line_total_rupees: ci.quantity * d.price,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        allergens: [...d.allergens],
        prep_minutes: d.prep_minutes,
      });
    }

    store.order_status_events.push({
      id: randomUUID(),
      order_id: orderId,
      user_id: userId,
      status: 'PLACED',
      note: 'Simulated order placed after Safety Passport verification.',
      occurred_at: nowIso,
    });

    store.cart_items = store.cart_items.filter((i) => i.cart_id !== cart.id);
    cart.restaurant_id = null;
    cart.active_budget_rupees = null;
    cart.cart_version += 1;
    cart.canonical_hash = '';
    for (const c of store.order_confirmations) {
      if (c.cart_id === cart.id && c.status === 'pending') {
        c.status = 'invalidated';
      }
    }

    writeStore(store);
    return {
      data: { ok: true, order_id: orderId, status: 'PLACED', total_rupees: subtotal },
      error: null,
    };
  }

  return { data: null, error: { message: `Unknown RPC ${fnName}` } };
}

export function createLocalPreviewSupabaseClient(
  role: 'anon' | 'authenticated' | 'service_role',
  actingUserId: string | null = null,
  actingToken = ''
): SupabaseClient {
  const auth = {
    async getUser(explicitToken?: string) {
      const tok = explicitToken ?? actingToken;
      if (tok) {
        const claims = verifyLocalAccessToken(tok);
        if (!claims) return { data: { user: null }, error: { message: 'Invalid token' } };
        const rec = findLocalUserById(claims.userId);
        return rec
          ? { data: { user: toSupabaseUser(rec) }, error: null }
          : { data: { user: null }, error: { message: 'User not found' } };
      }
      if (actingUserId) {
        const rec = findLocalUserById(actingUserId);
        return rec
          ? { data: { user: toSupabaseUser(rec) }, error: null }
          : { data: { user: null }, error: { message: 'User not found' } };
      }
      return { data: { user: null }, error: { message: 'Not authenticated' } };
    },
    async getSession() {
      if (!actingToken) return { data: { session: null }, error: null };
      return {
        data: {
          session: {
            access_token: actingToken,
            expires_in: 3600,
          },
        },
        error: null,
      };
    },
    async signInWithPassword(creds: { email: string; password: string }) {
      const res = signInLocalUser(creds.email, creds.password);
      if ('error' in res) {
        return { data: { user: null, session: null }, error: { message: res.error } };
      }
      return {
        data: {
          user: res.user,
          session: { access_token: res.token, expires_in: 3600 },
        },
        error: null,
      };
    },
    admin: {
      async createUser(input: {
        email: string;
        password: string;
        user_metadata?: Record<string, unknown>;
      }) {
        const meta = input.user_metadata ?? {};
        const res = signUpLocalUser({
          email: input.email,
          password: input.password,
          name: typeof meta.name === 'string' ? meta.name : undefined,
          city: meta.city as ProfileRow['city'] | undefined,
          diet: meta.diet as ProfileRow['diet'] | undefined,
          is_eval: Boolean(meta.is_eval),
        });
        if ('error' in res) {
          return { data: { user: null }, error: { message: res.error } };
        }
        return { data: { user: res.user }, error: null };
      },
    },
  };

  return {
    from(table: string) {
      return new LocalQueryBuilder(table as TableName, role, actingUserId);
    },
    rpc(fn: string, params: Record<string, unknown> = {}) {
      return Promise.resolve(executeLocalRpc(fn, params, role));
    },
    auth,
  } as unknown as SupabaseClient;
}
