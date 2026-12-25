import { spawn, execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const rootDir = process.cwd();
const previewDir = path.join(rootDir, '.local-preview');
const pidPath = path.join(previewDir, 'dev.pid');
const urlPath = path.join(previewDir, 'dev.url');

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, '127.0.0.1');
  });
}

async function pickPort(preferred = 3000) {
  for (let port = preferred; port < preferred + 10; port += 1) {
    if (await isPortAvailable(port)) return port;
  }
  throw new Error('No free local port available in range 3000-3009.');
}

async function main() {
  if (!existsSync(previewDir)) mkdirSync(previewDir, { recursive: true });
  if (!existsSync(path.join(previewDir, 'store.json'))) {
    execSync('node scripts/local-setup.mjs', { stdio: 'inherit' });
  }

  const preferred = Number(process.env.PORT ?? 3000);
  const port = await pickPort(Number.isFinite(preferred) ? preferred : 3000);
  const localUrl = `http://localhost:${port}`;
  const internalUrl = `http://127.0.0.1:${port}`;

  writeFileSync(urlPath, localUrl, 'utf8');

  const env = {
    ...process.env,
    TWIGGY_LOCAL_PREVIEW: 'true',
    NEXT_PUBLIC_APP_URL: localUrl,
    MCP_INTERNAL_BASE_URL: internalUrl,
    PORT: String(port),
  };

  // Load HMAC secret / optional Gemini key from .env.local if present without overwriting above overrides
  const envLocalPath = path.join(rootDir, '.env.local');
  if (existsSync(envLocalPath)) {
    for (const rawLine of readFileSync(envLocalPath, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const k = line.slice(0, eq).trim();
      const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (!k || k === 'NEXT_PUBLIC_APP_URL' || k === 'MCP_INTERNAL_BASE_URL') continue;
      if (v) env[k] = v;
    }
  }

  console.log(`Starting Twiggy Genie in isolated Local Preview Mode on ${localUrl} ...`);
  console.log(`Demo login: Open ${localUrl}/login and click "Try Demo as Omprakash (Pune)"`);

  const child = spawn('npx', ['next', 'dev', '--turbopack', '-p', String(port)], {
    cwd: rootDir,
    env,
    stdio: 'inherit',
  });

  if (child.pid) {
    writeFileSync(pidPath, String(child.pid), 'utf8');
  }

  const cleanup = () => {
    try {
      if (existsSync(pidPath)) unlinkSync(pidPath);
    } catch {
      // Ignore
    }
  };

  process.on('SIGINT', () => {
    child.kill('SIGINT');
    cleanup();
  });
  process.on('SIGTERM', () => {
    child.kill('SIGTERM');
    cleanup();
  });

  child.on('exit', (code) => {
    cleanup();
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
