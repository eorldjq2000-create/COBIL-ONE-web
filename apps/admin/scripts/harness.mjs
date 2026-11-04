import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../');

const gates = [
  { name: 'lint', command: 'node scripts/harness/lint-guard.mjs' },
  { name: 'typecheck', command: 'npm run typecheck' },
  { name: 'line-guard', command: 'node scripts/harness/line-guard.mjs' },
  { name: 'audit', command: 'node scripts/harness/audit-guard.mjs' },
  { name: 'test', command: 'npm run test' },
  { name: 'coverage', command: 'npx vitest run --coverage' },
  { name: 'build', command: 'npm run build' },
  { name: 'secret', command: 'node scripts/harness/secret-guard.mjs' },
  { name: 'rules-parity', command: 'node scripts/harness/rules-parity.mjs' },
  { name: 'indexes-parity', command: 'node scripts/harness/indexes-parity.mjs' },
  { name: 'kst-guard', command: 'node scripts/harness/kst-guard.mjs' },
  { name: 'error-leak', command: 'node scripts/harness/error-leak-guard.mjs' },
];

console.log('========================================');
console.log('   COBIL-admin Harness Verification    ');
console.log('========================================\n');

const results = [];
let passedCount = 0;

for (const gate of gates) {
  const startTime = Date.now();
  console.log(`[Running] ${gate.name} (${gate.command})...`);

  const proc = spawnSync(gate.command, {
    cwd: rootDir,
    shell: true,
    encoding: 'utf8',
    env: process.env,
  });

  const durationMs = Date.now() - startTime;
  const durationSec = (durationMs / 1000).toFixed(2);
  const success = proc.status === 0;

  if (success) {
    passedCount++;
  }

  results.push({
    name: gate.name,
    command: gate.command,
    exitCode: proc.status !== null ? proc.status : 1,
    durationSec,
    success,
    stdout: proc.stdout || '',
    stderr: proc.stderr || '',
  });
}

console.log('\n========================================');
console.log('             Harness Results            ');
console.log('========================================');
console.log(`최종 결과: ${passedCount}/${gates.length} 통과\n`);

console.log('| 순서 | 게이트명 | 실행 명령 | Exit Code | 소요 시간 | 결과 |');
console.log('|---|---|---|---|---|---|');

results.forEach((r, idx) => {
  const statusStr = r.success ? 'PASS' : 'FAIL';
  console.log(
    `| ${idx + 1} | ${r.name} | \`${r.command}\` | ${r.exitCode} | ${r.durationSec}s | ${statusStr} |`
  );
});

const failedGates = results.filter(r => !r.success);

if (failedGates.length > 0) {
  console.log('\n========================================');
  console.log('         Failed Gates Detail Log        ');
  console.log('========================================');

  failedGates.forEach(r => {
    console.log(`\n--- [FAIL] Gate ${r.name} (${r.command}) ---`);
    if (r.stdout.trim()) {
      console.log('[STDOUT]');
      console.log(r.stdout.trim());
    }
    if (r.stderr.trim()) {
      console.log('[STDERR]');
      console.log(r.stderr.trim());
    }
  });

  console.log('\n하네스 검증 실패 (exit code 1)');
  process.exit(1);
} else {
  console.log('\n모든 게이트 통과 (exit code 0)');
  process.exit(0);
}
