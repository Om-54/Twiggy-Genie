import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtIso: string;
}

const MEMORY_BUCKETS = new Map<string, { count: number; windowStartMs: number }>();

export function hashClientKey(rawIp: string, scope: string): string {
  return createHash('sha256').update(`${scope}:${rawIp}`).digest('hex').slice(0, 32);
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown-client';
}

/**
 * Sliding-window rate limit backed by `eval_rate_limits` table when Supabase admin
 * client is provided, falling back to process memory for unit tests.
 */
export async function checkRateLimit(params: {
  adminSupabase?: SupabaseClient | null;
  clientIp: string;
  scope: string;
  maxRequests: number;
  windowSeconds: number;
}): Promise<RateLimitResult> {
  const bucketKey = hashClientKey(params.clientIp, params.scope);
  const nowMs = Date.now();
  const windowMs = params.windowSeconds * 1000;

  if (params.adminSupabase) {
    try {
      const { data: rpcData, error: rpcError } = await params.adminSupabase.rpc(
        'check_and_increment_rate_limit',
        {
          p_bucket_key: bucketKey,
          p_max_requests: params.maxRequests,
          p_window_seconds: params.windowSeconds,
        }
      );

      if (!rpcError && rpcData && typeof rpcData === 'object') {
        const res = rpcData as { allowed?: boolean; remaining?: number; reset_at?: string };
        if (typeof res.allowed === 'boolean') {
          return {
            allowed: res.allowed,
            remaining: Number(res.remaining ?? 0),
            resetAtIso: String(res.reset_at ?? new Date(nowMs + windowMs).toISOString()),
          };
        }
      }
    } catch {
      // Fall through to memory bucket if RPC/table is unavailable in offline test mode
    }
  }

  const mem = MEMORY_BUCKETS.get(bucketKey);
  if (!mem || nowMs - mem.windowStartMs >= windowMs) {
    MEMORY_BUCKETS.set(bucketKey, { count: 1, windowStartMs: nowMs });
    return {
      allowed: true,
      remaining: Math.max(0, params.maxRequests - 1),
      resetAtIso: new Date(nowMs + windowMs).toISOString(),
    };
  }

  if (mem.count + 1 > params.maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      resetAtIso: new Date(mem.windowStartMs + windowMs).toISOString(),
    };
  }

  mem.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, params.maxRequests - mem.count),
    resetAtIso: new Date(mem.windowStartMs + windowMs).toISOString(),
  };
}
