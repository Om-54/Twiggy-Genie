import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';

const pidPath = path.resolve(process.cwd(), '.local-preview', 'dev.pid');
if (!existsSync(pidPath)) {
  console.log('No active .local-preview/dev.pid found.');
  process.exit(0);
}

const pid = Number(readFileSync(pidPath, 'utf8').trim());
if (Number.isFinite(pid) && pid > 0) {
  try {
    process.kill(pid, 'SIGTERM');
    console.log(`Stopped Twiggy Genie local server (PID ${pid}).`);
  } catch (err) {
    console.log(`Process ${pid} was already stopped (${err instanceof Error ? err.message : ''}).`);
  }
}

try {
  unlinkSync(pidPath);
} catch {
  // Ignore
}
