import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rootDir = path.resolve(__dirname, '../../');
const baselinePath = path.join(__dirname, 'baseline.json');

if (!fs.existsSync(baselinePath)) {
  console.error(`[Audit Guard] Baseline file not found: ${baselinePath}`);
  process.exit(1);
}

const baselineData = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const baselineAudit = baselineData.audit || { critical: 0, high: 0, moderate: 0, low: 0 };

console.log('[Audit Guard] Running npm audit --json...');
const res = spawnSync('npm audit --json', {
  cwd: rootDir,
  shell: true,
  encoding: 'utf8',
  maxBuffer: 20 * 1024 * 1024,
});

let auditData;
try {
  auditData = JSON.parse(res.stdout || '');
} catch (err) {
  console.error('[Audit Guard] FAIL: npm audit JSON 파싱에 실패했습니다.');
  if (res.stderr) console.error('[stderr]', res.stderr);
  process.exit(1);
}

const metaVulns = auditData?.metadata?.vulnerabilities || {};
const counts = {
  critical: metaVulns.critical ?? 0,
  high: metaVulns.high ?? 0,
  moderate: metaVulns.moderate ?? 0,
  low: metaVulns.low ?? 0,
};

console.log(
  `[Audit Guard] 현재 취약점: critical=${counts.critical}, high=${counts.high}, moderate=${counts.moderate}, low=${counts.low}` +
    ` (기준선: critical=${baselineAudit.critical}, high=${baselineAudit.high})`
);

const isHighOrCriticalIncreased =
  counts.critical > baselineAudit.critical || counts.high > baselineAudit.high;

if (isHighOrCriticalIncreased) {
  console.error('[Audit Guard] FAIL: critical 또는 high 취약점이 기준선을 초과했습니다!');
  console.error('취약 패키지 목록 (critical / high):');
  const vulns = auditData.vulnerabilities || {};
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
