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
const maxAllowed = baselineData.maxMatches ?? baselineData.maxFiles;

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
const leakRegex = /\b(e|err|error)\s*(\?\.|\.)\s*(message\b|\[\s*['"]message['"]\s*\])|\b(e|err|error)\s*\[\s*['"]message['"]\s*\]/g;
let totalMatches = 0;
const matchedDetails = [];

for (const file of routeFiles) {
  const content = fs.readFileSync(file, 'utf8');
  const matches = content.match(leakRegex);
  if (matches && matches.length > 0) {
    totalMatches += matches.length;
    const relPath = path.relative(rootDir, file).replace(/\\/g, '/');
    matchedDetails.push({ file: relPath, count: matches.length });
  }
}

console.log(`[Error Leak Guard] 에러 원문 노출 매치 건수: ${totalMatches} (기준선: ${maxAllowed})`);

if (totalMatches > maxAllowed) {
  console.error(`❌ [Error Leak Guard] FAIL: 에러 원문 노출 매치 건수(${totalMatches})가 기준선(${maxAllowed})을 초과했습니다.`);
  console.error('[Error Leak Guard] 매칭된 파일 목록:');
  matchedDetails.forEach((d) => console.error(`  - ${d.file} (${d.count}건)`));
  process.exit(1);
}

if (totalMatches < maxAllowed) {
  console.log(`[Error Leak Guard] PASS: 기준선을 ${totalMatches}로 낮출 수 있습니다. (현재: ${totalMatches} / 기존: ${maxAllowed})`);
} else {
  console.log('[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.');
}

process.exit(0);
