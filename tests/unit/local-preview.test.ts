import { describe, expect, it } from 'vitest';
import {
  createLocalPreviewSupabaseClient,
  LOCAL_DEMO_USER,
} from '@/lib/database/local-preview-store';
import { isLocalPreviewEnabled } from '@/lib/database/preview-mode';
import { GET as localAuthGet } from '@/app/api/local/auth/route';

describe('Isolated Local Preview Mode Fail-Closed Guardrails & RLS Emulation', () => {
  it('stays disabled by default and ALWAYS fails closed in production/Vercel/hosted env', () => {
    const prevFlag = process.env.TWIGGY_LOCAL_PREVIEW;
    const prevEnv = process.env.NODE_ENV;
    const prevVercel = process.env.VERCEL;
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

    delete process.env.TWIGGY_LOCAL_PREVIEW;
    expect(isLocalPreviewEnabled()).toBe(false);

    process.env.TWIGGY_LOCAL_PREVIEW = 'true';
    (process.env as Record<string, string>).NODE_ENV = 'production';
    expect(isLocalPreviewEnabled()).toBe(false);

    (process.env as Record<string, string>).NODE_ENV = 'development';
    process.env.VERCEL = '1';
    expect(isLocalPreviewEnabled()).toBe(false);

    delete process.env.VERCEL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    expect(isLocalPreviewEnabled()).toBe(false);

    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(isLocalPreviewEnabled()).toBe(true);

    if (prevFlag !== undefined) process.env.TWIGGY_LOCAL_PREVIEW = prevFlag;
    else delete process.env.TWIGGY_LOCAL_PREVIEW;
    if (prevEnv !== undefined) (process.env as Record<string, string>).NODE_ENV = prevEnv;
    if (prevVercel !== undefined) process.env.VERCEL = prevVercel;
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
  });

  it('returns 404 on /api/local/auth when TWIGGY_LOCAL_PREVIEW is disabled', async () => {
    const prevFlag = process.env.TWIGGY_LOCAL_PREVIEW;
    delete process.env.TWIGGY_LOCAL_PREVIEW;
    const res = await localAuthGet();
    expect(res.status).toBe(404);
    if (prevFlag !== undefined) process.env.TWIGGY_LOCAL_PREVIEW = prevFlag;
  });

  it('enforces RLS restrictions on authenticated local preview client (read-only on protected commerce tables)', async () => {
    const client = createLocalPreviewSupabaseClient('authenticated', LOCAL_DEMO_USER.id);

    const { error: orderInsertErr } = await client.from('orders').insert({
      id: 'ORD-FORGED',
      user_id: LOCAL_DEMO_USER.id,
      total_rupees: 1,
    });
    expect(orderInsertErr).not.toBeNull();

    const { error: confInsertErr } = await client.from('order_confirmations').insert({
      token_hash: 'forged',
      user_id: LOCAL_DEMO_USER.id,
    });
    expect(confInsertErr).not.toBeNull();

    const { error: rpcErr } = await client.rpc('place_order_atomic', {});
    expect(rpcErr).not.toBeNull();
  });
});
