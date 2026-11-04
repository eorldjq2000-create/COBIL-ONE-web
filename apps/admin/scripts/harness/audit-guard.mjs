import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { evaluateAudit } from './auditPolicy.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rootDir = path.resolve(__dirname, '../../');
const baselinePath = path.join(__dirname, 'baseline.json');
const exceptionsPath = path.join(__dirname, 'audit-exceptions.json');

if (!fs.existsSync(baselinePath)) {
  console.error(`[Audit Guard] Baseline file not found: ${baselinePath}`);
  process.exit(1);
}

const baselineData = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const baselineAudit = baselineData.audit || { critical: 0, high: 0, moderate: 0, low: 0 };

let exceptions = [];
if (fs.existsSync(exceptionsPath)) {
  try {
    exceptions = JSON.parse(fs.readFileSync(exceptionsPath, 'utf8'));
  } catch (err) {
    console.error(`[Audit Guard] FAIL: audit-exceptions.json 파싱 실패: ${err.message}`);
    process.exit(1);
  }
}

console.log('[Audit Guard] Running npm audit --json...');
const resFull = spawnSync('npm audit --json', {
  cwd: rootDir,
  shell: true,
  encoding: 'utf8',
  maxBuffer: 20 * 1024 * 1024,
});

let auditDataFull;
try {
  auditDataFull = JSON.parse(resFull.stdout || '');
} catch (err) {
  console.error('[Audit Guard] FAIL: npm audit JSON 파싱에 실패했습니다.');
  if (resFull.stderr) console.error('[stderr]', resFull.stderr);
  process.exit(1);
}

console.log('[Audit Guard] Running npm audit --omit=dev --json...');
const resProd = spawnSync('npm audit --omit=dev --json', {
  cwd: rootDir,
  shell: true,
  encoding: 'utf8',
  maxBuffer: 20 * 1024 * 1024,
});

let auditDataProd;
try {
  auditDataProd = JSON.parse(resProd.stdout || '');
} catch (err) {
  console.error('[Audit Guard] FAIL: npm audit --omit=dev JSON 파싱에 실패했습니다.');
  if (resProd.stderr) console.error('[stderr]', resProd.stderr);
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
const evalResult = evaluateAudit({
  full: auditDataFull,
  prod: auditDataProd,
  exceptions,
  today,
  baseline: baselineAudit,
});

if (evalResult.excepted && evalResult.excepted.length > 0) {
  console.log('[Audit Guard] 예외 적용된 취약점 목록:');
  const exceptionsByGhsa = new Map(exceptions.map((e) => [e.ghsa.toUpperCase(), e]));
  for (const item of evalResult.excepted) {
    const ex = exceptionsByGhsa.get(item.ghsa.toUpperCase());
    console.log(`  - [예외 적용] ${item.pkg} (${item.ghsa}, 만료일: ${ex?.expires || 'N/A'})`);
  }
}

const counts = evalResult.counts;
console.log(
  `[Audit Guard] 현재 취약점: critical=${counts.critical}, high=${counts.high}, moderate=${counts.moderate}, low=${counts.low}` +
    ` (기준선: critical=${baselineAudit.critical}, high=${baselineAudit.high})`
);

if (!evalResult.ok) {
  console.error('[Audit Guard] FAIL: critical 또는 high 취약점이 기준선을 초과했습니다!');
  for (const reason of evalResult.reasons) {
    console.error(`  - ${reason}`);
  }
  console.error('취약 패키지 목록 (critical / high):');
  const vulns = auditDataFull.vulnerabilities || {};
  for (const [pkgName, vuln] of Object.entries(vulns)) {
    if (vuln.severity === 'critical' || vuln.severity === 'high') {
      console.error(`  - ${pkgName} (${vuln.severity}): ${vuln.via?.[0]?.title || 'vulnerability detected'}`);
    }
  }
  process.exit(1);
} else if (counts.critical < baselineAudit.critical || counts.high < baselineAudit.high) {
  console.log(
    `[Audit Guard] PASS: 취약점이 줄어들었습니다. 기준선을 낮출 수 있습니다. (현재: critical=${counts.critical}, high=${counts.high} / 기존: critical=${baselineAudit.critical}, high=${baselineAudit.high})`
  );
  process.exit(0);
} else {
  console.log('[Audit Guard] PASS: 보안 취약점 래칫 검사를 통과했습니다.');
  process.exit(0);
}
