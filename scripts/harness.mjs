import { spawn } from 'child_process';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import { startSmokeServer } from './harness/smoke-server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../');

export const HEAVY_GATE_NAMES = new Set([
  'typecheck',
  'typecheck:strict',
  'pg',
  'ui',
  'coverage',
  'build',
]);

export const gates = [
  { name: 'lint', cmd: 'npm run lint' },
  { name: 'i18n', cmd: 'npm run check-i18n' },
  { name: 'line-guard', cmd: 'node scripts/harness/line-guard.mjs' },
  { name: 'test-collection', cmd: 'node scripts/harness/test-collection-guard.mjs' },
  { name: 'audit', cmd: 'node --test scripts/harness/auditPolicy.test.mjs && node scripts/harness/audit-guard.mjs' },
  { name: 'secret', cmd: 'node scripts/harness/secret-guard.mjs' },
  { name: 'portal-auth-points', cmd: 'node scripts/harness/portal-auth-points.mjs' },
  { name: 'kst-guard', cmd: 'node scripts/harness/kst-guard.mjs' },
  { name: 'error-leak', cmd: 'node scripts/harness/error-leak-guard.mjs' },
  { name: 'view-inline', cmd: 'node scripts/harness/view-inline-guard.mjs' },
  { name: 'modal-portal', cmd: 'node scripts/harness/modal-portal-guard.mjs' },
  { name: 'route-params-guard', cmd: 'node scripts/harness/route-params-guard.mjs' },
  { name: 'firebase-ratchet', cmd: 'node scripts/harness/firebase-ratchet.mjs' },
  { name: 'direct-fetch-ratchet', cmd: 'node scripts/harness/direct-fetch-ratchet.mjs' },
  { name: 'client-secret', cmd: 'node scripts/harness/client-secret-guard.mjs' },
  { name: 'typecheck', cmd: 'npm run typecheck' },
  { name: 'typecheck:strict', cmd: 'npm run typecheck:strict' },
  { name: 'pg', cmd: 'npx vitest run -c vitest.pg.config.mts' },
  { name: 'ui', cmd: 'npx vitest run -c vitest.ui.config.mts' },
  { name: 'coverage', cmd: 'npx vitest run --coverage' },
  { name: 'build', cmd: 'npm run build' },
  { name: 'api-smoke', cmd: 'node scripts/harness/api-smoke.mjs' },
];

let completedCount = 0;

export function resetCompletedCount() {
  completedCount = 0;
}

function checkPgServer() {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(1500);
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.on('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(5432, '127.0.0.1');
  });
}

export async function runGate(gate, totalCount) {
  const startTime = Date.now();

  if (gate.name === 'pg') {
    const isPgUp = await checkPgServer();
    if (!isPgUp) {
      const durationMs = Date.now() - startTime;
      const durationSec = (durationMs / 1000).toFixed(1) + 's';
      completedCount++;
      console.log(`[${completedCount}/${totalCount}] ${gate.name} 완료 (FAIL, ${durationSec})`);
      return {
        name: gate.name,
        passed: false,
        skipped: false,
        status: 'FAIL',
        duration: durationSec,
        stdout: '',
        stderr: 'WSL Postgres 를 켜라 (127.0.0.1:5432 연결 실패)\n',
      };
    }
  }

  return new Promise((resolve) => {
    const heapEnv = HEAVY_GATE_NAMES.has(gate.name)
      ? { NODE_OPTIONS: [process.env.NODE_OPTIONS, '--max-old-space-size=4096'].filter(Boolean).join(' ') }
      : {};
    const child = spawn(gate.cmd, {
      cwd: rootDir,
      shell: true,
      env: (gate.env || HEAVY_GATE_NAMES.has(gate.name)) ? { ...process.env, ...heapEnv, ...(gate.env || {}) } : process.env,
    });

    let stdout = '';
    let stderr = '';

    if (child.stdout) {
      child.stdout.on('data', (data) => {
        stdout += data.toString();
      });
    }
    if (child.stderr) {
      child.stderr.on('data', (data) => {
        stderr += data.toString();
      });
    }

    child.on('close', (code) => {
      const durationMs = Date.now() - startTime;
      const durationSec = (durationMs / 1000).toFixed(1) + 's';

      const isSkipped = code === 0 && (
        /(^|\n)\s*\[?([A-Za-z0-9-_ ]+\]?\s+)?SKIP[:(]/i.test(stdout) ||
        /(^|\n)\s*\[SKIP\]/i.test(stdout) ||
        stdout.includes('SKIP:') ||
        stderr.includes('SKIP:')
      );

      completedCount++;
      let status = 'FAIL';
      if (isSkipped) {
        status = 'SKIP';
      } else if (code === 0) {
        status = 'PASS';
      }

      console.log(`[${completedCount}/${totalCount}] ${gate.name} 완료 (${status}, ${durationSec})`);

      resolve({
        name: gate.name,
        passed: code === 0 && !isSkipped,
        skipped: isSkipped,
        status,
        duration: durationSec,
        stdout,
        stderr,
      });
    });

    child.on('error', (err) => {
      const durationMs = Date.now() - startTime;
      const durationSec = (durationMs / 1000).toFixed(1) + 's';
      stderr += (err.message || String(err)) + '\n';

      completedCount++;
      console.log(`[${completedCount}/${totalCount}] ${gate.name} 완료 (FAIL, ${durationSec})`);

      resolve({
        name: gate.name,
        passed: false,
        skipped: false,
        status: 'FAIL',
        duration: durationSec,
        stdout,
        stderr,
      });
    });
  });
}

export async function scheduleGates(gateList, runGateFn, options = {}) {
  const maxHeavy = options.maxHeavyConcurrency ?? 1;
  const heavySet = options.heavyGateNames ?? HEAVY_GATE_NAMES;
  const startSmokeServerFn = options.startSmokeServer ?? startSmokeServer;

  let activeHeavy = 0;
  const heavyQueue = [];

  function acquireHeavySlot() {
    if (activeHeavy < maxHeavy) {
      activeHeavy++;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      heavyQueue.push(resolve);
    });
  }

  function releaseHeavySlot() {
    activeHeavy--;
    if (heavyQueue.length > 0 && activeHeavy < maxHeavy) {
      activeHeavy++;
      const next = heavyQueue.shift();
      next();
    }
  }

  let buildResultPromise = null;
  let resolveBuildResult = null;
  const buildGate = gateList.find((g) => g.name === 'build');
  if (buildGate) {
    buildResultPromise = new Promise((resolve) => {
      resolveBuildResult = resolve;
    });
  }

  const tasks = gateList.map(async (gate) => {
    if (gate.name === 'api-smoke' && buildResultPromise) {
      const buildResult = await buildResultPromise;
      if (!buildResult || !buildResult.passed) {
        const durationSec = '0.0s';
        if (runGateFn === runGate) {
          completedCount++;
          console.log(`[${completedCount}/${gateList.length}] ${gate.name} 완료 (FAIL, ${durationSec})`);
        }
        return {
          name: gate.name,
          passed: false,
          skipped: false,
          status: 'FAIL',
          duration: durationSec,
          stdout: '',
          stderr: 'build 실패로 실행 불가\n',
        };
      }

      let smokeServer = null;
      try {
        smokeServer = await startSmokeServerFn();
        const gateWithEnv = {
          ...gate,
          env: {
            ...process.env,
            SMOKE_BASE_URL: smokeServer.url,
          },
        };
        return await runGateFn(gateWithEnv, gateList.length);
      } catch (err) {
        const durationSec = '0.0s';
        if (runGateFn === runGate) {
          completedCount++;
          console.log(`[${completedCount}/${gateList.length}] ${gate.name} 완료 (FAIL, ${durationSec})`);
        }
        return {
          name: gate.name,
          passed: false,
          skipped: false,
          status: 'FAIL',
          duration: durationSec,
          stdout: '',
          stderr: `smoke-server 기동 실패: ${err.message || String(err)}\n`,
        };
      } finally {
        if (smokeServer) {
          await smokeServer.stop();
        }
      }
    }

    const isHeavy = heavySet.has(gate.name);
    if (isHeavy) {
      await acquireHeavySlot();
      try {
        const result = await runGateFn(gate, gateList.length);
        if (gate.name === 'build' && resolveBuildResult) {
          resolveBuildResult(result);
        }
        return result;
      } catch (err) {
        if (gate.name === 'build' && resolveBuildResult) {
          resolveBuildResult({ name: 'build', passed: false, status: 'FAIL' });
        }
        throw err;
      } finally {
        releaseHeavySlot();
      }
    } else {
      return await runGateFn(gate, gateList.length);
    }
  });

  return Promise.all(tasks);
}

export async function main() {
  console.log('========================================');
  console.log('  MY-DB 게이트 인프라 하네스 실행 시작 (스케줄링)');
  console.log('========================================\n');

  const overallStartTime = Date.now();
  const rawResults = await scheduleGates(gates, runGate);
  const totalWallClock = ((Date.now() - overallStartTime) / 1000).toFixed(1) + 's';

  const resultMap = new Map(rawResults.map((r) => [r.name, r]));

  console.log('\n========================================');
  console.log('              하네스 결과 요약           ');
  console.log('========================================');
  console.log(`${'게이트'.padEnd(20)} ${'결과'.padEnd(7)} 소요`);
  console.log('----------------------------------------');

  let passCount = 0;
  let skipCount = 0;
  let failCount = 0;

  for (const gate of gates) {
    const res = resultMap.get(gate.name);
    if (res.skipped) {
      skipCount++;
    } else if (res.passed) {
      passCount++;
    } else {
      failCount++;
    }
    console.log(`${gate.name.padEnd(20)} ${res.status.padEnd(7)} ${res.duration.padStart(6)}`);
  }

  console.log('----------------------------------------');
  const allowSkip = process.env.HARNESS_ALLOW_SKIP === '1';
  const overallPassed = failCount === 0 && (skipCount === 0 || allowSkip);

  let summaryText = `${passCount}/${gates.length} 통과`;
  if (skipCount > 0) {
    summaryText += ` (${skipCount} 건너뜀)`;
  }
  if (failCount > 0) {
    summaryText += ` (${failCount} 실패)`;
  }
  summaryText += ` — ${overallPassed ? 'PASS' : 'FAIL'} (총 소요시간: ${totalWallClock})`;
  if (skipCount > 0 && !allowSkip) {
    summaryText += ' [SKIP 발생으로 FAIL 판정: HARNESS_ALLOW_SKIP=1 로 허용 가능]';
  }
  console.log(summaryText);
  console.log('========================================\n');

  const failedGates = gates.map((g) => resultMap.get(g.name)).filter((r) => !r.passed && !r.skipped);
  if (failedGates.length > 0) {
    console.log('--- [실패한 게이트 세부 로그] ---');
    for (const fg of failedGates) {
      console.log(`\n========================================`);
      console.log(`❌ FAIL: ${fg.name}`);
      console.log(`========================================`);
      if (fg.stdout.trim()) {
        console.log('[stdout]');
        console.log(fg.stdout.trim());
      }
      if (fg.stderr.trim()) {
        console.log('[stderr]');
        console.log(fg.stderr.trim());
      }
    }
  }

  process.exit(overallPassed ? 0 : 1);
}

const isDirectRun = process.argv[1] && (
  path.resolve(process.argv[1]) === path.resolve(__filename) ||
  path.resolve(process.argv[1]).endsWith('harness.mjs')
);

if (isDirectRun) {
  main();
}
