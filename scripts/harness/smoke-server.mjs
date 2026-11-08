import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

const activeSmokeServers = new Set();

let cleanupRegistered = false;
export function registerCleanupHooks() {
  if (cleanupRegistered) return;
  cleanupRegistered = true;
  const cleanupAll = () => {
    for (const server of activeSmokeServers) {
      try {
        if (process.platform === 'win32' && server.pid) {
          spawnSync('taskkill', ['/pid', String(server.pid), '/f', '/t'], { stdio: 'ignore' });
        }
        if (server.process && server.process.exitCode === null) {
          server.process.kill('SIGKILL');
        }
      } catch {}
    }
    activeSmokeServers.clear();
  };
  process.once('exit', cleanupAll);
  process.once('SIGINT', cleanupAll);
  process.once('SIGTERM', cleanupAll);
}
registerCleanupHooks();

export async function findAvailablePort(preferredPort = 0, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE' && preferredPort > 0) {
        resolve(findAvailablePort(preferredPort + 1, host));
      } else {
        reject(err);
      }
    });
    server.listen(preferredPort, host, () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : preferredPort;
      server.close((closeErr) => (closeErr ? reject(closeErr) : resolve(port)));
    });
  });
}

export async function waitForReady(url, options = {}) {
  const timeoutMs = options.timeoutMs ?? 30000;
  const intervalMs = options.intervalMs ?? 200;
  const child = options.child ?? null;
  const startTime = Date.now();

  while (Date.now() - startTime < timeoutMs) {
    if (child && child.exitCode !== null) {
      throw new Error(`서버 프로세스가 조기 종료되었습니다 (exitCode: ${child.exitCode})`);
    }
    try {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(id);
      if (res.status > 0) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`서버 준비 대기 시간 초과 (${timeoutMs}ms): ${url}`);
}

export async function stopSmokeServer(controller) {
  if (!controller) return;
  activeSmokeServers.delete(controller);
  const child = controller.process;
  const pid = controller.pid || (child ? child.pid : null);
  if (child && child.exitCode !== null) return;

  if (pid && process.platform === 'win32') {
    try {
      spawnSync('taskkill', ['/pid', String(pid), '/f', '/t'], { stdio: 'ignore' });
    } catch {}
  }

  if (child && child.exitCode === null) {
    try {
      child.kill('SIGTERM');
    } catch {}
    await new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      const timer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch {}
        resolve();
      }, 1500);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

export async function startSmokeServer(options = {}) {
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? (await findAvailablePort(0, host));
  const cwd = options.cwd ?? rootDir;
  const timeoutMs = options.timeoutMs ?? 30000;
  const healthPath = options.healthPath ?? '/api/health';

  const isWindows = process.platform === 'win32';

  let command;
  let args;
  let useShell = false;

  if (options.command) {
    command = options.command;
    args = options.args ?? [];
    useShell = Boolean(options.shell);
  } else {
    const nextBin = path.join(rootDir, 'node_modules', '.bin', isWindows ? 'next.cmd' : 'next');
    if (fs.existsSync(nextBin)) {
      command = nextBin;
      args = ['start', '-p', String(port), '-H', host];
      useShell = isWindows;
    } else {
      command = isWindows ? 'npx.cmd' : 'npx';
      args = ['next', 'start', '-p', String(port), '-H', host];
      useShell = isWindows;
    }
  }

  const child = spawn(command, args, {
    cwd,
    shell: useShell,
    env: {
      ...process.env,
      PORT: String(port),
      HOSTNAME: host,
      ...(options.env || {}),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  child.stdout?.on('data', (d) => { stdout += d.toString(); });
  child.stderr?.on('data', (d) => { stderr += d.toString(); });

  const controller = {
    port,
    host,
    url: `http://${host}:${port}`,
    process: child,
    pid: child.pid,
    getStdout: () => stdout,
    getStderr: () => stderr,
    stop: async () => stopSmokeServer(controller),
  };

  activeSmokeServers.add(controller);

  try {
    const healthUrl = `${controller.url}${healthPath}`;
    await waitForReady(healthUrl, { timeoutMs, child });
    return controller;
  } catch (err) {
    await controller.stop();
    const details = stderr.trim() || stdout.trim();
    const message = details ? `${err.message} (${details.slice(-300)})` : err.message;
    throw new Error(message);
  }
}
