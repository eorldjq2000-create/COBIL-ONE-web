import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rootDir = path.resolve(__dirname, '../../');
const srcDir = path.join(rootDir, 'src');
const baselinePath = path.join(__dirname, 'baseline.json');

if (!fs.existsSync(baselinePath)) {
  console.error(`[Line Guard] Baseline file not found: ${baselinePath}`);
  process.exit(1);
}

const baselineData = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const maxAllowed = baselineData.maxFilesOver200;

function scanDirectory(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  const list = fs.readdirSync(dir);
  for (const item of list) {
    const fullPath = path.join(dir, item);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      if (item !== 'node_modules' && item !== '.next') {
        results = results.concat(scanDirectory(fullPath));
      }
    } else if (item.endsWith('.ts') || item.endsWith('.tsx')) {
      results.push(fullPath);
    }
  }
  return results;
}

const files = scanDirectory(srcDir);
const overList = [];

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  const lineCount = content.split(/\r?\n/).length;
  if (lineCount > 200) {
    const relativePath = path.relative(rootDir, file).replace(/\\/g, '/');
    overList.push({ path: relativePath, lines: lineCount });
  }
}

const currentCount = overList.length;
console.log(`[Line Guard] 200줄 초과 파일 개수: ${currentCount} (기준선: ${maxAllowed})`);

if (currentCount > maxAllowed) {
  console.error(`[Line Guard] FAIL: 200줄 초과 파일 수(${currentCount})가 기준선(${maxAllowed})을 초과했습니다.`);
  console.error('[Line Guard] 초과 파일 목록:');
  overList.forEach(item => console.error(`  - ${item.path} (${item.lines}줄)`));
  process.exit(1);
} else if (currentCount < maxAllowed) {
  console.log(`[Line Guard] PASS: 기준선을 ${currentCount}로 낮출 수 있습니다. (현재: ${currentCount} / 기존 기준선: ${maxAllowed})`);
} else {
  console.log('[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.');
}
