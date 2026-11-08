import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

export const DIRECT_FETCH_REGEX =
  /(?<![a-zA-Z0-9_$])(?:globalThis\.)?fetch\s*\(|from\s+['"]axios['"]|require\s*\(\s*['"]axios['"]\)|axios\s*\(/;

export function isTestFile(filePath) {
  const norm = filePath.replace(/\\/g, '/');
  return (
    norm.includes('/__tests__/') ||
    norm.endsWith('.test.ts') ||
    norm.endsWith('.test.tsx') ||
    norm.endsWith('.test.js') ||
    norm.endsWith('.test.jsx') ||
    norm.endsWith('.test.mjs') ||
    norm.endsWith('.spec.ts') ||
    norm.endsWith('.spec.tsx') ||
    norm.endsWith('.spec.js') ||
    norm.endsWith('.spec.jsx')
  );
}

export function scanSourceFiles(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name !== 'node_modules' &&
        entry.name !== '.next' &&
        entry.name !== 'dist' &&
        entry.name !== 'coverage'
      ) {
        results = results.concat(scanSourceFiles(fullPath));
      }
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
      if (!isTestFile(fullPath)) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

export function evaluateDirectFetchRatchet(srcDir, baselinePath) {
  if (!fs.existsSync(baselinePath)) {
    throw new Error(`[Direct-Fetch Ratchet] Baseline file not found: ${baselinePath}`);
  }

  const baselineData = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  const maxAllowed = baselineData.maxFiles;
  if (typeof maxAllowed !== 'number') {
    throw new Error(`[Direct-Fetch Ratchet] Invalid maxFiles in baseline: ${maxAllowed}`);
  }

  const files = scanSourceFiles(srcDir);
  const matchedFiles = [];

  for (const file of files) {
    const norm = file.replace(/\\/g, '/');
    // outbound 공용 송신 모듈은 안전 송신 구현체이므로 직접 fetch 허용
    if (norm.includes('src/server/outbound/')) {
      continue;
    }

    const content = fs.readFileSync(file, 'utf8');
    if (DIRECT_FETCH_REGEX.test(content)) {
      const rel = path.relative(rootDir, file).replace(/\\/g, '/');
      matchedFiles.push(rel);
    }
  }

  const currentCount = matchedFiles.length;
  const passed = currentCount <= maxAllowed;
  const canLower = currentCount < maxAllowed;

  return {
    passed,
    canLower,
    currentCount,
    maxAllowed,
    matchedFiles,
  };
}

export function run() {
  const targetSrc = process.env.DIRECT_FETCH_SRC_DIR || path.join(rootDir, 'src');
  const targetBaseline =
    process.env.DIRECT_FETCH_BASELINE_PATH ||
    path.join(__dirname, 'direct-fetch-baseline.json');

  try {
    const res = evaluateDirectFetchRatchet(targetSrc, targetBaseline);

    if (!res.passed) {
      console.error(
        `[Direct-Fetch Ratchet] FAIL: 직접 fetch/axios 호출 파일 수가 기준선(${res.maxAllowed})을 초과했습니다.`
      );
      console.error(
        `  - 현재 측정치: ${res.currentCount}개 (초과: +${res.currentCount - res.maxAllowed}개)`
      );
      process.exit(1);
    }

    console.log(
      `[Direct-Fetch Ratchet] PASS: 직접 fetch/axios 호출 파일 수 ${res.currentCount}개 (기준선: ${res.maxAllowed}개)`
    );
    if (res.canLower) {
      console.log(
        `[Direct-Fetch Ratchet] INFO: 기준선을 낮출 수 있습니다: 현재 ${res.currentCount} < 기준선 ${res.maxAllowed}`
      );
    }
    process.exit(0);
  } catch (err) {
    console.error(`[Direct-Fetch Ratchet] ERROR: ${err.message}`);
    process.exit(1);
  }
}

const isDirectRun =
  process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectRun) {
  run();
}
