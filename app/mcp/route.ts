import { createMcpHandler } from 'mcp-handler';
import { NextResponse } from 'next/server';
import { resolveStrictBearerAuth } from '@/lib/auth/session';
import { CommerceError } from '@/lib/guardrails/errors';
import { redactSecrets } from '@/lib/guardrails/sanitizer';
import { registerTwiggyMcpTools } from '@/lib/mcp/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Accept',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

async function handleAuthenticatedMcp(request: Request): Promise<Response> {
  try {
    const auth = await resolveStrictBearerAuth(request);

    const handler = createMcpHandler(
      (server) => {
        registerTwiggyMcpTools(server, auth);
      },
      {
        serverInfo: {
          name: 'twiggy-genie-mcp',
          version: '1.0.0',
        },
        verboseLogs: false,
      }
    );

    const response = await handler(request);
    return withCors(response);
  } catch (err) {
    if (err instanceof CommerceError) {
      const headers: Record<string, string> = { ...CORS_HEADERS };
      if (err.code === 'AUTH_REQUIRED') {
        headers['WWW-Authenticate'] = 'Bearer realm="twiggy-genie-mcp"';
      }
      return NextResponse.json(err.toJSON(), {
        status: err.httpStatus,
        headers,
      });
    }

    return NextResponse.json(
      {
        ok: false,
        error_code: 'INVALID_INPUT',
        message: redactSecrets(err instanceof Error ? err.message : 'MCP request failed.'),
      },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

export async function GET(request: Request) {
  return handleAuthenticatedMcp(request);
}

export async function POST(request: Request) {
  return handleAuthenticatedMcp(request);
}

export async function DELETE(request: Request) {
  return handleAuthenticatedMcp(request);
}
