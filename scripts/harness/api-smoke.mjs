import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rootDir = path.resolve(__dirname, '../../');
const hurlFile = path.join(rootDir, 'tests/smoke/health.hurl');

const baseUrl = process.env.SMOKE_BASE_URL || 'http://localhost:3000';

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

// 1. Check if hurl is installed
const checkHurl = spawnSync('hurl --version', {
  cwd: rootDir,
  shell: true,
  encoding: 'utf8',
});

if (checkHurl.status !== 0 || checkHurl.error) {
  console.log('[API Smoke] SKIP: hurl 미설치로 API 스모크 테스트를 건너뜁니다.');
  console.log('[API Smoke] 설치 안내: https://hurl.dev');
  process.exit(0);
}

// 2. Check if the target server is running
let serverUp = false;
try {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2000);
  const res = await fetch(`${baseUrl}/api/health`, {
    signal: controller.signal,
  });
  clearTimeout(timeoutId);
  serverUp = res.status > 0;
} catch (err) {
  serverUp = false;
}

if (!serverUp) {
  console.log(`[API Smoke] SKIP: 대상 서버(${baseUrl})가 응답하지 않아 API 스모크 테스트를 건너뜁니다.`);
  console.log('[API Smoke] 로컬 테스트 시 `npm run dev` 또는 `npm run start`로 서버를 먼저 실행하세요.');
  process.exit(0);
}

// 3. Execute Hurl tests
console.log(`[API Smoke] Running hurl tests against ${baseUrl}...`);
const hurlCmd = `hurl --test --variable base="${baseUrl}" "${hurlFile}"`;

const hurlRes = spawnSync(hurlCmd, {
  cwd: rootDir,
  shell: true,
  encoding: 'utf8',
});

if (hurlRes.status !== 0) {
  console.error('[API Smoke] FAIL: API 스모크 테스트 실패');
  if (hurlRes.stdout) console.log(hurlRes.stdout);
  if (hurlRes.stderr) console.error(hurlRes.stderr);
  process.exit(1);
}

console.log('[API Smoke] PASS: 모든 API 스모크 테스트 통과');
if (hurlRes.stdout) console.log(hurlRes.stdout);
process.exit(0);
