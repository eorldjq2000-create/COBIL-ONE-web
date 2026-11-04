import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rootDir = path.resolve(__dirname, '../../');
const srcDir = path.join(rootDir, 'src');
const baselinePath = path.join(__dirname, 'baseline.json');

if (!fs.existsSync(baselinePath)) {
  console.error('[line-guard] baseline.json 파일을 찾을 수 없습니다.');
  process.exit(1);
}

const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const maxFilesOver200 = baseline.maxFilesOver200;

function scanTsFiles(dir) {
  let files = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.next') {
        files = files.concat(scanTsFiles(fullPath));
      }
    } else if (entry.isFile()) {
      if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
        files.push(fullPath);
      }
    }
  }
  return files;
}

const tsFiles = scanTsFiles(srcDir);
const over200Files = [];

for (const filePath of tsFiles) {
  const content = fs.readFileSync(filePath, 'utf8');
  const lineCount = content.split('\n').length;
  if (lineCount > 200) {
    const relativePath = path.relative(rootDir, filePath).replace(/\\/g, '/');
    over200Files.push({ path: relativePath, lineCount });
  }
}

const currentCount = over200Files.length;

console.log(`[line-guard] 현재 200줄 초과 파일 개수: ${currentCount} (기준선: ${maxFilesOver200})`);

if (currentCount > maxFilesOver200) {
  console.error(`[line-guard] 실패: 200줄 초과 파일 개수(${currentCount})가 기준선(${maxFilesOver200})을 초과했습니다.`);
  console.error('초과 파일 목록:');
  over200Files.forEach(f => console.error(`  - ${f.path}: ${f.lineCount}줄`));
  process.exit(1);
} else if (currentCount < maxFilesOver200) {
  console.log(`[line-guard] 안내: 200줄 초과 파일 개수(${currentCount})가 기준선(${maxFilesOver200})보다 적습니다. 기준선을 ${currentCount}로 낮출 수 있습니다.`);
} else {
  console.log('[line-guard] 통과: 200줄 초과 파일 개수가 기준선과 일치합니다.');
}

process.exit(0);
