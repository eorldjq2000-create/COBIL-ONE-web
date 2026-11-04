import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rootDir = path.resolve(__dirname, '../../');
const baselinePath = path.join(__dirname, 'baseline.json');
const exceptionsPath = path.join(__dirname, 'secret-exceptions.json');

if (!fs.existsSync(baselinePath)) {
  console.error(`[Secret Guard] Baseline file not found: ${baselinePath}`);
  process.exit(1);
}

const baselineData = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const maxAllowed = baselineData.maxSecretFindings ?? 0;

let fileExceptions = [];
if (fs.existsSync(exceptionsPath)) {
  try {
    fileExceptions = JSON.parse(fs.readFileSync(exceptionsPath, 'utf8'));
  } catch (err) {
    console.error(`[Secret Guard] Failed to parse secret-exceptions.json: ${err.message}`);
  }
}

const EXCEPTED_PATHS = new Set([
  '.env.local',
  ...fileExceptions,
]);

// Ensure PATH includes tool directories on Windows
if (process.platform === 'win32') {
  const extraDirs = [
    'C:\\Program Files\\hurl',
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft\\WinGet\\Packages\\AquaSecurity.Trivy_Microsoft.Winget.Source_8wekyb3d8bbwe'),
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft\\WinGet\\Links'),
  ];
  for (const d of extraDirs) {
    if (fs.existsSync(d) && !process.env.PATH?.includes(d)) {
      process.env.PATH = `${d};${process.env.PATH}`;
    }
  }
}

// 1. Check if trivy is installed
const checkTrivy = spawnSync('trivy --version', {
  cwd: rootDir,
  shell: true,
  encoding: 'utf8',
});

if (checkTrivy.status !== 0 || checkTrivy.error) {
  console.log('[Secret Guard] SKIP: trivy 미설치로 시크릿 스캔을 건너뜁니다.');
  console.log('[Secret Guard] 설치 안내: https://trivy.dev');
  process.exit(0);
}

console.log('[Secret Guard] Running trivy secret scan...');
const skipDirs = 'node_modules,.next,dist,coverage,.git';
const cmd = `trivy fs --scanners secret --format json --quiet --skip-dirs "${skipDirs}" .`;

const scanRes = spawnSync(cmd, {
  cwd: rootDir,
  shell: true,
  encoding: 'utf8',
  maxBuffer: 50 * 1024 * 1024,
});

if (scanRes.error) {
  console.error('[Secret Guard] FAIL: trivy 실행 중 오류 발생:', scanRes.error.message);
  process.exit(1);
}

let trivyData;
try {
  const stdout = (scanRes.stdout || '').trim();
  if (!stdout) {
    trivyData = { Results: [] };
  } else {
    trivyData = JSON.parse(stdout);
  }
} catch (err) {
  console.error('[Secret Guard] FAIL: trivy JSON 파싱에 실패했습니다.');
  if (scanRes.stderr) console.error('[stderr]', scanRes.stderr);
  process.exit(1);
}

function normalizePath(targetPath) {
  if (!targetPath) return '';
  const resolved = path.resolve(rootDir, targetPath);
  return path.relative(rootDir, resolved).replace(/\\/g, '/');
}

const exceptedFindings = [];
const unexceptedFindings = [];

if (Array.isArray(trivyData.Results)) {
  for (const result of trivyData.Results) {
    const normTarget = normalizePath(result.Target || '');
    if (Array.isArray(result.Secrets)) {
      for (const secret of result.Secrets) {
        const item = {
          target: normTarget || result.Target || 'unknown',
          ruleId: secret.RuleID || secret.Title || 'Secret',
          severity: secret.Severity || 'UNKNOWN',
          startLine: secret.StartLine || null,
        };
        if (EXCEPTED_PATHS.has(normTarget) || normTarget.startsWith('.env.')) {
          exceptedFindings.push(item);
        } else {
          unexceptedFindings.push(item);
        }
      }
    }
  }
}

if (exceptedFindings.length > 0) {
  console.warn(`[Secret Guard] WARNING: 예외 허용 경로에서 시크릿이 탐지되었습니다 (${exceptedFindings.length}건):`);
  for (const f of exceptedFindings) {
    const lineInfo = f.startLine ? `:${f.startLine}` : '';
    console.warn(`  - [WARNING] Rule ID: ${f.ruleId}, Path: ${f.target}${lineInfo}`);
  }
}

const unexceptedCount = unexceptedFindings.length;
console.log(`[Secret Guard] 미허용 시크릿 발견 건수: ${unexceptedCount} (허용 기준선: ${maxAllowed})`);

if (unexceptedCount > maxAllowed) {
  console.error(`[Secret Guard] FAIL: 예외 목록 외 시크릿이 발견되었습니다 (${unexceptedCount}건).`);
  console.error('[Secret Guard] 위반 목록 (보안상 시크릿 값은 출력하지 않음):');
  for (const f of unexceptedFindings) {
    const lineInfo = f.startLine ? `:${f.startLine}` : '';
    console.error(`  - [FAIL] Rule ID: ${f.ruleId}, Path: ${f.target}${lineInfo}`);
  }
  process.exit(1);
}

console.log('[Secret Guard] PASS: 예외 목록 외 미허용 시크릿이 발견되지 않았습니다. (검사 통과)');
process.exit(0);
