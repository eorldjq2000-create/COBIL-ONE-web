import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rootDir = path.resolve(__dirname, '../../');
const apiDir = path.join(rootDir, 'src/app/api');
const baselinePath = path.join(__dirname, 'error-leak-baseline.json');

if (!fs.existsSync(baselinePath)) {
  console.error(`[Error Leak Guard] Baseline file not found: ${baselinePath}`);
  process.exit(1);
}

const baselineData = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const maxAllowed = baselineData.maxFiles;

function findRouteFiles(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  const list = fs.readdirSync(dir);
  for (const item of list) {
    const fullPath = path.join(dir, item);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      results = results.concat(findRouteFiles(fullPath));
    } else if (item === 'route.ts') {
      results.push(fullPath);
    }
  }
  return results;
}

const routeFiles = findRouteFiles(apiDir);
const leakRegex = /err(or)?\??\.message/;
const matchedFiles = [];

for (const file of routeFiles) {
  const content = fs.readFileSync(file, 'utf8');
  if (leakRegex.test(content)) {
    const relPath = path.relative(rootDir, file).replace(/\\/g, '/');
    matchedFiles.push(relPath);
  }
}

const currentCount = matchedFiles.length;
console.log(`[Error Leak Guard] 에러 원문 노출 route.ts 파일 수: ${currentCount} (기준선: ${maxAllowed})`);

if (currentCount > maxAllowed) {
  console.error(`❌ [Error Leak Guard] FAIL: 에러 원문 노출 파일 수(${currentCount})가 기준선(${maxAllowed})을 초과했습니다.`);
  console.error('[Error Leak Guard] 매칭된 파일 목록:');
  matchedFiles.forEach((f) => console.error(`  - ${f}`));
  process.exit(1);
}

if (currentCount < maxAllowed) {
  console.log(`[Error Leak Guard] PASS: 기준선을 ${currentCount}로 낮출 수 있습니다. (현재: ${currentCount} / 기존: ${maxAllowed})`);
} else {
  console.log('[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.');
}

process.exit(0);
