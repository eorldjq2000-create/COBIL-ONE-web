import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

export const FIREBASE_IMPORT_REGEX = /(?:from|\bimport|\brequire)\s*\(?\s*['"](@\/lib\/firebase|@\/lib\/firebase-admin|@\/lib\/firebaseAdmin|firebase|firebase-admin)(?:\/[^'"]*)?['"]/;

export function isTestFile(filePath) {
  const norm = filePath.replace(/\\/g, '/');
  return norm.includes('/__tests__/') ||
    norm.endsWith('.test.ts') ||
    norm.endsWith('.test.tsx') ||
    norm.endsWith('.test.js') ||
    norm.endsWith('.test.jsx') ||
    norm.endsWith('.test.mjs') ||
    norm.endsWith('.spec.ts') ||
    norm.endsWith('.spec.tsx') ||
    norm.endsWith('.spec.js') ||
    norm.endsWith('.spec.jsx');
}

export function scanSourceFiles(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.next' && entry.name !== 'dist' && entry.name !== 'coverage') {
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

export function evaluateFirebaseRatchet(srcDir, baselinePath) {
  if (!fs.existsSync(baselinePath)) {
    throw new Error(`[Firebase Ratchet] Baseline file not found: ${baselinePath}`);
  }

  const baselineData = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  const maxAllowed = baselineData.maxFiles;
  if (typeof maxAllowed !== 'number') {
    throw new Error(`[Firebase Ratchet] Invalid maxFiles in baseline: ${maxAllowed}`);
  }

  const files = scanSourceFiles(srcDir);
  const matchedFiles = [];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    if (FIREBASE_IMPORT_REGEX.test(content)) {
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
  const targetSrc = process.env.FIREBASE_SRC_DIR || path.join(rootDir, 'src');
  const targetBaseline = process.env.FIREBASE_BASELINE_PATH || path.join(__dirname, 'firebase-baseline.json');

  try {
    const res = evaluateFirebaseRatchet(targetSrc, targetBaseline);

    if (!res.passed) {
      console.error(`[Firebase Ratchet] FAIL: Firebase import 파일 수가 기준선(${res.maxAllowed})을 초과했습니다.`);
      console.error(`  - 현재 측정치: ${res.currentCount}개 (초과: +${res.currentCount - res.maxAllowed}개)`);
      process.exit(1);
    }

    console.log(`[Firebase Ratchet] PASS: Firebase import 파일 수 ${res.currentCount}개 (기준선: ${res.maxAllowed}개)`);
    if (res.canLower) {
      console.log(`[Firebase Ratchet] INFO: 기준선을 낮출 수 있습니다: 현재 ${res.currentCount} < 기준선 ${res.maxAllowed}`);
    }
    process.exit(0);
  } catch (err) {
    console.error(`[Firebase Ratchet] ERROR: ${err.message}`);
    process.exit(1);
  }
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectRun) {
  run();
}
