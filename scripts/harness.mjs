import { spawn } from 'child_process';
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
  { name: 'rules-parity', cmd: 'node scripts/harness/rules-parity.mjs' },
  { name: 'indexes-parity', cmd: 'node scripts/harness/indexes-parity.mjs' },
  { name: 'usage-limits-parity', cmd: 'node scripts/harness/usage-limits-parity.mjs' },
  { name: 'portal-auth-points', cmd: 'node scripts/harness/portal-auth-points.mjs' },
  { name: 'kst-guard', cmd: 'node scripts/harness/kst-guard.mjs' },
  { name: 'error-leak', cmd: 'node scripts/harness/error-leak-guard.mjs' },
  { name: 'view-inline', cmd: 'node scripts/harness/view-inline-guard.mjs' },
  { name: 'modal-portal', cmd: 'node scripts/harness/modal-portal-guard.mjs' },
  { name: 'route-params-guard', cmd: 'node scripts/harness/route-params-guard.mjs' },
];

let completedCount = 0;

function runGate(gate, totalCount) {
  return new Promise((resolve) => {
    const startTime = Date.now();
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
      const passed = code === 0;

      completedCount++;
      const statusTag = passed ? 'PASS' : 'FAIL';
      console.log(`[${completedCount}/${totalCount}] ${gate.name} 완료 (${statusTag}, ${durationSec})`);

      resolve({
        name: gate.name,
        passed,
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
  console.log(`${'게이트'.padEnd(18)} ${'결과'.padEnd(7)} 소요`);
  console.log('----------------------------------------');

  let passCount = 0;
  for (const gate of gates) {
    const res = resultMap.get(gate.name);
    const statusStr = res.passed ? 'PASS' : 'FAIL';
    if (res.passed) passCount++;
    console.log(`${gate.name.padEnd(18)} ${statusStr.padEnd(7)} ${res.duration.padStart(6)}`);
  }

  console.log('----------------------------------------');
  const overallPassed = passCount === gates.length;
  const summaryText = `${passCount}/${gates.length} 통과 — ${overallPassed ? 'PASS' : 'FAIL'} (총 소요시간: ${totalWallClock})`;
  console.log(summaryText);
  console.log('========================================\n');

  const failedGates = gates.map((g) => resultMap.get(g.name)).filter((r) => !r.passed);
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
