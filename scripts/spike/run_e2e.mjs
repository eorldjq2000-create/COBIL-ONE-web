import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import dotenv from 'dotenv';

const envPath = path.resolve('.env.spike.local');
if (fs.existsSync(envPath)) {
  const envConfig = dotenv.parse(fs.readFileSync(envPath));
  for (const k in envConfig) {
    process.env[k] = envConfig[k];
  }
}

// Fallback Firebase dummy credentials to satisfy legacy layout components during local E2E
process.env.NEXT_PUBLIC_FIREBASE_API_KEY ??= 'fake-emulator-key';
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ??= 'demo-cobil-e2e';
process.env.FIREBASE_PROJECT_ID ??= 'demo-cobil-e2e';
process.env.FIREBASE_CLIENT_EMAIL ??= 'e2e-service-account@demo-cobil-e2e.iam.gserviceaccount.com';
process.env.NEXT_PUBLIC_USE_EMULATORS ??= '1';

if (!process.env.FIREBASE_PRIVATE_KEY) {
  const { privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  process.env.FIREBASE_PRIVATE_KEY = privateKey;
}

const isWindows = process.platform === 'win32';
const npxCmd = isWindows ? 'npx.cmd' : 'npx';

console.log('Starting Next.js dev server with --webpack for spike...');
const nextProcess = spawn(npxCmd, ['next', 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', '3000'], {
  env: process.env,
  shell: true,
  stdio: ['ignore', 'pipe', 'pipe'],
});

nextProcess.stdout.on('data', (d) => {
  process.stdout.write('[Next.js] ' + d.toString());
});
nextProcess.stderr.on('data', (d) => {
  process.stderr.write('[Next.js err] ' + d.toString());
});

function cleanup() {
  console.log('Shutting down dev server...');
  if (isWindows && nextProcess.pid) {
    try {
      spawnSync('taskkill', ['/pid', nextProcess.pid.toString(), '/f', '/t'], { stdio: 'ignore' });
    } catch {}
  } else {
    nextProcess.kill('SIGTERM');
  }
}

process.on('SIGINT', () => {
  cleanup();
  process.exit(1);
});
process.on('SIGTERM', () => {
  cleanup();
  process.exit(1);
});

async function waitForPort(port = 3000, host = '127.0.0.1', timeoutMs = 90000) {
  const start = Date.now();
  console.log(`Waiting for port ${port} to open...`);
  while (Date.now() - start < timeoutMs) {
    const isOpen = await new Promise((resolve) => {
      const socket = new net.Socket();
      socket.setTimeout(2000);
      socket.on('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.on('error', () => {
        socket.destroy();
        resolve(false);
      });
      socket.on('timeout', () => {
        socket.destroy();
        resolve(false);
      });
      socket.connect(port, host);
    });
    if (isOpen) {
      console.log(`\nPort ${port} is open!`);
      return true;
    }
    process.stdout.write('.');
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Port ${port} did not open in time.`);
}

async function warmupRoute(url = 'http://127.0.0.1:3000/ko/login', timeoutMs = 180000) {
  console.log(`Warming up route ${url}...`);
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      console.log(`Warmup completed for ${url} with status: ${res.statusCode}`);
      res.resume();
      resolve(true);
    });
    req.on('error', (err) => {
      console.warn('Warmup request error:', err.message);
      resolve(false);
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      reject(new Error(`Warmup timed out after ${timeoutMs}ms`));
    });
  });
}

async function main() {
  try {
    await waitForPort(3000);
    await warmupRoute('http://127.0.0.1:3000/ko/login');
    await warmupRoute('http://127.0.0.1:3000/api/v2/r/employment-contracts');
    await warmupRoute('http://127.0.0.1:3000/ko/hr/contracts');
    process.env.E2E_BASE_URL = 'http://127.0.0.1:3000';

    console.log('Running Playwright tests...');
    const testFile = process.argv[2] ?? 'tests/e2e/auth_swap.spec.ts';
    const extraArgs = process.argv[2] ? process.argv.slice(3) : [];
    const testResult = spawnSync(
      npxCmd,
      ['playwright', 'test', testFile, '--project=chromium', ...extraArgs],
      {
        shell: true,
        stdio: 'inherit',
        env: process.env,
      }
    );

    cleanup();
    process.exit(testResult.status ?? 0);
  } catch (err) {
    console.error('E2E run failed:', err);
    cleanup();
    process.exit(1);
  }
}

main();
