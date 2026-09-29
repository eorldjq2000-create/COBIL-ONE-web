import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rootIdx = process.argv.indexOf('--root');
const rootDir = rootIdx !== -1 && process.argv[rootIdx + 1]
  ? path.resolve(process.argv[rootIdx + 1])
  : path.resolve(__dirname, '../../');

const TARGET_DIRS = [
  'src/app',
  'src/components',
  'src/hooks',
  'src/lib',
  'src/services',
];

// 허용 목록(권한을 저장·편집·전달하는 파일, 판정 아님) — 정확히 이 파일들만:
const ALLOWED_EXACT_FILES = new Set([
  'src/app/api/hr/staff/staffUpdateExecutor.ts',
  'src/app/api/hr/staff/guardRequest.ts',
  'src/app/api/companies/staff-update/route.ts',
  'src/app/api/companies/join/route.ts',
  'src/app/api/companies/delete/route.ts',
  'src/app/api/scm/route.ts',
  'src/app/api/companies/branches-collection/route.ts',
  'src/app/[lang]/mobile/settings/components/MobileSettingsContent.tsx',
]);

const ALLOWED_PREFIXES = [
  'src/app/api/auth/',
];

function isAllowlisted(relPath) {
  const norm = relPath.replace(/\\/g, '/');
  // src/components/staff/** (JoinDateField.tsx 제외 — 판정이므로 대상)
  if (norm.startsWith('src/components/staff/') && norm !== 'src/components/staff/JoinDateField.tsx') {
    return true;
  }
  if (ALLOWED_PREFIXES.some(prefix => norm.startsWith(prefix))) {
    return true;
  }
  if (ALLOWED_EXACT_FILES.has(norm)) {
    return true;
  }
  return false;
}

const ALLOWED_PERSONAL_KEYS = new Set([
  'canViewAllPayroll',
  'canViewAllBranches',
  'canManageEmployeeId',
  'canViewEvaluations',
  'canRollbackWORM',
  'canManageBranches',
]);

const permLevelCompRegex = /(?:\b(?:permission_level|permissionLevel|pLevel)\b[\s\S]*?(?:>=|(?<!=)>(?![=>]))\s*\d+|\d+\s*(?:<=|(?<!=)<(?![=<]))[\s\S]*?\b(?:permission_level|permissionLevel|pLevel)\b)/;

function collectFiles(dir) {
  const fullDir = path.join(rootDir, dir);
  if (!fs.existsSync(fullDir)) return [];
  const results = [];
  const entries = fs.readdirSync(fullDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(fullDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(path.join(dir, entry.name)));
    } else if (entry.isFile()) {
      if ((entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) && !entry.name.includes('.test.')) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

const allFiles = TARGET_DIRS.flatMap(collectFiles);
const violations = [];

for (const filePath of allFiles) {
  const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/');
  if (isAllowlisted(relPath)) {
    continue;
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;

    // 위반 1: custom_permissions 변수 할당 또는 권한 필드 읽기 (개인 전용 키만 포함된 경우는 허용)
    if (line.includes('custom_permissions')) {
      const withoutStringLiterals = line.replace(/['"][^'"]*custom_permissions[^'"]*['"]/g, '');
      if (withoutStringLiterals.includes('custom_permissions')) {
        // Find properties read from custom_permissions
        const propMatches = [];
        const readPropRegex = /custom_permissions(?:\s*as\s+[^)]+?\))?\s*(?:\.|\?\.|\['|\[")([A-Za-z0-9_]+)/g;
        let pm;
        while ((pm = readPropRegex.exec(withoutStringLiterals)) !== null) {
          propMatches.push(pm[1]);
        }

        const canProps = propMatches.filter(p => p.startsWith('can'));
        if (canProps.length > 0) {
          const disallowed = canProps.filter(k => !ALLOWED_PERSONAL_KEYS.has(k));
          if (disallowed.length > 0) {
            violations.push({
              file: relPath,
              line: lineNum,
              reason: `Disallowed custom_permissions key(s) [${disallowed.join(', ')}]: ${line.trim()}`,
              text: line.trim(),
            });
          }
        } else {
          // Check if custom_permissions itself is stored in a variable:
          // e.g. const/let/var x = ... custom_permissions
          const assignPattern = /(?:const|let|var|\b\w+)\s*=\s*(?:(?!\b[A-Za-z0-9_]+\s*\()[^;\n])*?\bcustom_permissions\b/;
          if (assignPattern.test(withoutStringLiterals)) {
            if (!/\bcustom_permissions\s*\??\.\s*[A-Za-z0-9_]+/.test(withoutStringLiterals)) {
              violations.push({
                file: relPath,
                line: lineNum,
                reason: `Disallowed custom_permissions variable assignment: ${line.trim()}`,
                text: line.trim(),
              });
            }
          }
        }
      }
    }

    // 위반 2: permission_level 또는 이를 담은 변수를 >=, > 로 비교
    if (permLevelCompRegex.test(line)) {
      violations.push({
        file: relPath,
        line: lineNum,
        reason: `Disallowed permission_level comparison (>= or >): ${line.trim()}`,
        text: line.trim(),
      });
    }
  }
}

if (violations.length > 0) {
  console.error(`FAIL view-inline: ${violations.length} violation(s) found`);
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line} - ${v.reason}`);
  }
  process.exit(1);
} else {
  console.log('PASS view-inline guard: 0 violations found');
  process.exit(0);
}
