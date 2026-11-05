import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';

process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIREBASE_STORAGE_EMULATOR_HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';
process.env.FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'demo-cobil-e2e';
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = 'demo-cobil-e2e';
process.env.NEXT_PUBLIC_USE_EMULATORS = '1';
process.env.FIREBASE_CLIENT_EMAIL = 'e2e-service-account@demo-cobil-e2e.iam.gserviceaccount.com';
process.env.PORT = '3100';
process.env.E2E_BASE_URL = 'http://127.0.0.1:3100';

if (!process.env.FIREBASE_PRIVATE_KEY) {
  const { privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  process.env.FIREBASE_PRIVATE_KEY = privateKey;
}

const isWin = process.platform === 'win32';
const npxCmd = isWin ? 'npx.cmd' : 'npx';

function runProc(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: 'inherit', shell: isWin, ...opts });
    p.on('close', (code) => {
      if (code === 0) resolve(code);
      else reject(new Error(`Command ${cmd} ${args.join(' ')} failed with code ${code}`));
    });
    p.on('error', reject);
  });
}

function waitForServer(url, timeoutMs = 90000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        if (res.statusCode && res.statusCode < 500) {
          resolve(true);
        } else {
          retry();
        }
      });
      req.on('error', retry);
      req.setTimeout(2000, () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() - start > timeoutMs) {
        reject(new Error(`Timed out waiting for server at ${url}`));
      } else {
        setTimeout(check, 1000);
      }
    };

    check();
  });
}

async function main() {
  console.log('[E2E-RUN] 1. Executing seed...');
  await runProc(npxCmd, ['tsx', 'scripts/e2e/seed/writeSeedCli.ts']);
  console.log('[E2E-RUN] Seed completed.');

  console.log('[E2E-RUN] 2. Starting Next.js app on port 3100...');
  const nextCmd = isWin ? 'npm.cmd' : 'npm';
  let serverProcess;
  if (fs.existsSync('.next/BUILD_ID') && process.env.NEXT_PUBLIC_USE_EMULATORS !== '1') {
    serverProcess = spawn(nextCmd, ['run', 'start', '--', '-p', '3100', '-H', '127.0.0.1'], {
      stdio: 'inherit',
      shell: isWin,
      env: process.env,
    });
  } else {
    serverProcess = spawn(nextCmd, ['run', 'dev', '--', '-p', '3100', '-H', '127.0.0.1'], {
      stdio: 'inherit',
      shell: isWin,
      env: process.env,
    });
  }

  const cleanup = () => {
    if (serverProcess && !serverProcess.killed) {
      console.log('[E2E-RUN] Stopping Next.js server...');
      serverProcess.kill();
    }
  };

  process.on('SIGINT', () => { cleanup(); process.exit(1); });
  process.on('SIGTERM', () => { cleanup(); process.exit(1); });

  try {
    await waitForServer('http://127.0.0.1:3100/ko/login', 90000);
    console.log('[E2E-RUN] Next.js is ready at http://127.0.0.1:3100');

    const extraArgs = process.argv.slice(2);
    console.log('[E2E-RUN] 3. Running Playwright tests with args:', extraArgs);
    const pwArgs = ['playwright', 'test', ...extraArgs];
    await runProc(npxCmd, pwArgs, { env: process.env });
    console.log('[E2E-RUN] Playwright completed successfully.');
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error('[E2E-RUN] Error:', err.message);
  process.exit(1);
});
