import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rootIdx = process.argv.indexOf('--root');
const rootDir = rootIdx !== -1 && process.argv[rootIdx + 1]
  ? path.resolve(process.argv[rootIdx + 1])
  : path.resolve(__dirname, '../../');

const targetDirs = [
  path.join(rootDir, 'src/app'),
  path.join(rootDir, 'src/components'),
  path.join(rootDir, 'src/hooks'),
];

const ALLOWED_KEYS = new Set([
  'canViewAllPayroll',
  'canViewAllBranches',
  'canManageEmployeeId',
  'canViewEvaluations',
]);

const regexA = /custom_permissions\s*\??\.\s*((?:canView|canWrite|canApprove|canManage)[A-Za-z]*)/g;
const regexB = /permission_level\s*\|\|\s*10\)\s*>=\s*80/;

function collectFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath));
    } else if (entry.isFile()) {
      if ((entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) && !entry.name.includes('.test.')) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

const allFiles = targetDirs.flatMap(collectFiles);
const violations = [];

for (const filePath of allFiles) {
  const normPath = filePath.replace(/\\/g, '/');
  // 화면(UI View) 대상: staff 권한 편집 화면 및 서버 API 라우트(/src/app/api/) 제외
  if (normPath.includes('/src/components/staff/') || normPath.includes('/src/app/api/')) {
    continue;
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;

    // Check regexA
    let match;
    regexA.lastIndex = 0;
    while ((match = regexA.exec(line)) !== null) {
      const key = match[1];
      if (!ALLOWED_KEYS.has(key)) {
        violations.push({
          file: path.relative(rootDir, filePath).replace(/\\/g, '/'),
          line: lineNum,
          reason: `Disallowed inline permission check: ${match[0]}`,
          text: line.trim(),
        });
      }
    }

    // Check regexB
    if (regexB.test(line)) {
      violations.push({
        file: path.relative(rootDir, filePath).replace(/\\/g, '/'),
        line: lineNum,
        reason: 'Legacy permission_level >= 80 check',
        text: line.trim(),
      });
    }
  }
}

if (violations.length > 0) {
  console.error(`FAIL view-inline: ${violations.length} violation(s) found`);
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line} - ${v.reason} -> "${v.text}"`);
  }
  process.exit(1);
} else {
  console.log('PASS view-inline guard: 0 violations found');
  process.exit(0);
}
