import { spawn } from 'child_process';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../');

const gates = [
  { name: 'lint', cmd: 'npm run lint' },
  { name: 'typecheck', cmd: 'npm run typecheck' },
  { name: 'typecheck:strict', cmd: 'npm run typecheck:strict' },
  { name: 'i18n', cmd: 'npm run check-i18n' },
  { name: 'line-guard', cmd: 'node scripts/harness/line-guard.mjs' },
  { name: 'audit', cmd: 'node scripts/harness/audit-guard.mjs' },
  { name: 'coverage', cmd: 'npx vitest run --coverage' },
  { name: 'build', cmd: 'npm run build' },
  { name: 'secret', cmd: 'node scripts/harness/secret-guard.mjs' },
  { name: 'api-smoke', cmd: 'node scripts/harness/api-smoke.mjs' },
  { name: 'portal-auth-points', cmd: 'node scripts/harness/portal-auth-points.mjs' },
  { name: 'kst-guard', cmd: 'node scripts/harness/kst-guard.mjs' },
  { name: 'error-leak', cmd: 'node scripts/harness/error-leak-guard.mjs' },
  { name: 'view-inline', cmd: 'node scripts/harness/view-inline-guard.mjs' },
  { name: 'modal-portal', cmd: 'node scripts/harness/modal-portal-guard.mjs' },
  { name: 'route-params-guard', cmd: 'node scripts/harness/route-params-guard.mjs' },
  { name: 'pg', cmd: 'npx vitest run -c vitest.pg.config.mts' },
  { name: 'ui', cmd: 'npx vitest run -c vitest.ui.config.mts' },
  { name: 'firebase-ratchet', cmd: 'node scripts/harness/firebase-ratchet.mjs' },
  { name: 'client-secret', cmd: 'node scripts/harness/client-secret-guard.mjs' },
];

let completedCount = 0;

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

async function runGate(gate, totalCount) {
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
    const child = spawn(gate.cmd, {
      cwd: rootDir,
      shell: true,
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

async function main() {
  console.log('========================================');
  console.log('  MY-DB 게이트 인프라 하네스 실행 시작 (병렬)');
  console.log('========================================\n');

  const overallStartTime = Date.now();
  const rawResults = await Promise.all(gates.map((g) => runGate(g, gates.length)));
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

main();
