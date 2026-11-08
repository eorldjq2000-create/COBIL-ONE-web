import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');
export const defaultHurlFile = path.join(rootDir, 'tests/smoke/health.hurl');

export function ensureToolPaths() {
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
}

export function isHurlInstalled() {
  ensureToolPaths();
  const checkHurl = spawnSync('hurl --version', {
    cwd: rootDir,
    shell: true,
    encoding: 'utf8',
  });
  return checkHurl.status === 0 && !checkHurl.error;
}

export async function isServerUp(baseUrl, timeoutMs = 2000) {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(`${baseUrl}/api/health`, {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    return res.status > 0;
  } catch {
    return false;
  }
}

export function runHurl(baseUrl, hurlFilePath = defaultHurlFile) {
  ensureToolPaths();
  const hurlCmd = `hurl --test --variable base="${baseUrl}" "${hurlFilePath}"`;
  return spawnSync(hurlCmd, {
    cwd: rootDir,
    shell: true,
    encoding: 'utf8',
  });
}

export async function run() {
  const baseUrl = process.env.SMOKE_BASE_URL || 'http://localhost:3000';

  if (!isHurlInstalled()) {
    console.log('[API Smoke] SKIP: hurl 미설치로 API 스모크 테스트를 건너뜁니다.');
    console.log('[API Smoke] 설치 안내: https://hurl.dev');
    return 0;
  }

  const serverUp = await isServerUp(baseUrl);
  if (!serverUp) {
    if (process.env.SMOKE_BASE_URL) {
      console.error(`[API Smoke] FAIL: 대상 서버(${baseUrl})가 응답하지 않습니다.`);
      return 1;
    }
    console.log(`[API Smoke] SKIP: 대상 서버(${baseUrl})가 응답하지 않아 API 스모크 테스트를 건너뜁니다.`);
    console.log('[API Smoke] 로컬 테스트 시 `npm run dev` 또는 `npm run start`로 서버를 먼저 실행하세요.');
    return 0;
  }

  console.log(`[API Smoke] Running hurl tests against ${baseUrl}...`);
  const hurlRes = runHurl(baseUrl);

  if (hurlRes.status !== 0) {
    console.error('[API Smoke] FAIL: API 스모크 테스트 실패');
    if (hurlRes.stdout) console.log(hurlRes.stdout);
    if (hurlRes.stderr) console.error(hurlRes.stderr);
    return 1;
  }

  console.log('[API Smoke] PASS: 모든 API 스모크 테스트 통과');
  if (hurlRes.stdout) console.log(hurlRes.stdout);
  return 0;
}

const isDirectRun = process.argv[1] && (
  path.resolve(process.argv[1]) === path.resolve(__filename) ||
  path.resolve(process.argv[1]).endsWith('api-smoke.mjs')
);

if (isDirectRun) {
  run().then((code) => {
    process.exit(code ?? 0);
  });
}
