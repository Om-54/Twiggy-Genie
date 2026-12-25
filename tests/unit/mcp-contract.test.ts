import { describe, expect, it } from 'vitest';
import { McpServer } from '@modelcontextprotocol/server';
import type { AuthContext } from '@/lib/auth/session';
import { registerTwiggyMcpTools } from '@/lib/mcp/server';
import { OPTIONS as mcpOptions, POST as mcpPost } from '@/app/mcp/route';
import { POST as evalTokenPost } from '@/app/api/eval/token/route';
import { GET as healthGet } from '@/app/api/health/route';

describe('MCP /mcp endpoint contract & exact 8 tools', () => {
  it('registers the exact 8 competition-required MCP tools', () => {
    const server = new McpServer({ name: 'test-mcp', version: '1.0.0' });
    const registeredNames: string[] = [];
    const origRegisterTool = server.registerTool.bind(server);

    // Spy on registerTool calls to verify exact 8 tool names
    server.registerTool = ((name: string, config: unknown, cb: unknown) => {
      registeredNames.push(name);
      return origRegisterTool(name, config as never, cb as never);
    }) as typeof server.registerTool;

    const fakeAuth = {
      user: { id: '00000000-0000-0000-0000-000000000001' },
      accessToken: 'fake-jwt',
      supabase: {},
      mode: 'bearer',
    } as unknown as AuthContext;

    registerTwiggyMcpTools(server, fakeAuth);

    expect(registeredNames).toEqual([
      'search_restaurants',
      'get_menu',
      'add_to_cart',
      'view_cart',
      'preview_order',
      'place_order',
      'track_order',
      'cancel_order',
    ]);
    expect(registeredNames).toHaveLength(8);
  });

  it('serves CORS 204 on OPTIONS /mcp without rejecting unauthenticated preflight', async () => {
    const res = await mcpOptions();
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('access-control-allow-headers')).toContain('Authorization');
    expect(res.headers.get('access-control-allow-methods')).toContain('POST');
  });

  it('rejects unauthenticated POST /mcp with 401 AUTH_REQUIRED + WWW-Authenticate', async () => {
    const req = new Request('http://localhost:3000/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });

    const res = await mcpPost(req);
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain('Bearer');
    const json = (await res.json()) as { ok: boolean; error_code: string };
    expect(json.ok).toBe(false);
    expect(json.error_code).toBe('AUTH_REQUIRED');
  });

  it('rejects invalid /api/eval/token payloads with 400 INVALID_INPUT', async () => {
    const req = new Request('http://localhost:3000/api/eval/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        diet: 'paleo',
        allergens: [],
        city: 'Atlantis',
      }),
    });

    const res = await evalTokenPost(req);
    expect(res.status).toBe(400);
    const json = (await res.json()) as { ok: boolean; error_code: string };
    expect(json.ok).toBe(false);
    expect(json.error_code).toBe('INVALID_INPUT');
  });

  it('reports 503 cleanly on GET /api/health when Supabase env is unconfigured', async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    const res = await healthGet();
    expect(res.status).toBe(503);
    const json = (await res.json()) as { ok: boolean; database: string };
    expect(json.ok).toBe(false);
    expect(json.database).toBe('unconfigured');
    if (prevUrl) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
  });
});
