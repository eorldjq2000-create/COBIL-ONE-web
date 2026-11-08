import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

export const SENSITIVE_KEYWORD_REGEX = /\b[A-Za-z0-9_]*(?:rrn|resident|account|token|password|secret)[A-Za-z0-9_]*\b/i;
export const FORBIDDEN_ENV_KEYWORD_REGEX = /(SECRET|PRIVATE|SERVICE_ROLE|PASSWORD|TOKEN)/i;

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

export function isClientFile(filePath, content) {
  const norm = filePath.replace(/\\/g, '/');
  if (
    norm.includes('/src/components/') ||
    norm.includes('/src/hooks/') ||
    norm.includes('/src/contexts/')
  ) {
    return true;
  }
  return /['"]use client['"]/.test(content);
}

export function stripStringLiterals(code) {
  // Remove single and double quotes
  let s = code
    .replace(/'(?:[^'\\]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\]|\\.)*"/g, '""');
  // Remove static template literal portions outside ${...}
  s = s.replace(/`([^`$]*(?:\$(?!\{)[^`$]*)*)`/g, '``');
  return s;
}

export function evaluateClientSecretGuard({ srcDir, allowlistPath }) {
  if (!fs.existsSync(allowlistPath)) {
    throw new Error(`[Client Secret Guard] Allowlist file not found: ${allowlistPath}`);
  }

  const allowlist = JSON.parse(fs.readFileSync(allowlistPath, 'utf8'));
  const allFiles = scanSourceFiles(srcDir);
  const violations = [];

  const envAccessRegex = /process\.env(?:\.([A-Za-z0-9_]+)|\[['"]([A-Za-z0-9_]+)['"]\])/g;

  for (const file of allFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (!isClientFile(file, content)) {
      continue;
    }

    const relPath = path.relative(rootDir, file).replace(/\\/g, '/');
    const lines = content.split(/\r?\n/);

    lines.forEach((line, idx) => {
      const lineNum = idx + 1;

      // Rule 1 & Rule 2: process.env checks
      let envMatch;
      const localEnvRegex = new RegExp(envAccessRegex);
      while ((envMatch = localEnvRegex.exec(line)) !== null) {
        const varName = envMatch[1] || envMatch[2];
        if (!varName) continue;

        // NODE_ENV is standard for client bundles (inlined by Next.js / bundler)
        if (varName === 'NODE_ENV') continue;

        // Rule 1: Must start with NEXT_PUBLIC_
        if (!varName.startsWith('NEXT_PUBLIC_')) {
          violations.push({
            rule: 1,
            file: relPath,
            line: lineNum,
            message: `화면 코드에서 비-NEXT_PUBLIC_ 환경변수 사용 감지: process.env.${varName}`,
          });
          continue;
        }

        // Rule 2: Disallowed sensitive keywords in NEXT_PUBLIC_ variable name
        if (FORBIDDEN_ENV_KEYWORD_REGEX.test(varName)) {
          violations.push({
            rule: 2,
            file: relPath,
            line: lineNum,
            message: `NEXT_PUBLIC_ 변수명에 금지된 민감 키워드 포함: ${varName}`,
          });
          continue;
        }

        // Rule 2: Must be in allowlist
        if (!allowlist.includes(varName)) {
          violations.push({
            rule: 2,
            file: relPath,
            line: lineNum,
            message: `허용 목록에 없는 NEXT_PUBLIC_ 변수 사용 감지: ${varName}`,
          });
        }
      }

      // Rule 3: console.log logging sensitive variables
      if (line.includes('console.log')) {
        // Strip string literals to inspect passed variables and expressions
        const stripped = stripStringLiterals(line);
        const logMatch = /console\.log\s*\((.*)\)/.exec(stripped);
        if (logMatch) {
          const argsText = logMatch[1];
          if (SENSITIVE_KEYWORD_REGEX.test(argsText)) {
            violations.push({
              rule: 3,
              file: relPath,
              line: lineNum,
              message: `화면 코드 console.log 에 민감 변수(주민번호/계좌/토큰/비밀번호/시크릿) 노출 감지: ${line.trim()}`,
            });
          }
        }
      }
    });
  }

  return {
    passed: violations.length === 0,
    violations,
  };
}

export function run() {
  const targetSrc = process.env.CLIENT_GUARD_SRC_DIR || path.join(rootDir, 'src');
  const targetAllowlist = process.env.CLIENT_GUARD_ALLOWLIST_PATH || path.join(__dirname, 'client-env-allowlist.json');

  try {
    const res = evaluateClientSecretGuard({
      srcDir: targetSrc,
      allowlistPath: targetAllowlist,
    });

    if (!res.passed) {
      console.error(`[Client Secret Guard] FAIL: ${res.violations.length}건의 화면 번들 보안 위반이 발견되었습니다.`);
      for (const v of res.violations) {
        console.error(`  - [Rule ${v.rule}] ${v.file}:${v.line} -> ${v.message}`);
      }
      process.exit(1);
    }

    console.log('[Client Secret Guard] PASS: 모든 화면 번들 환경변수 및 콘솔 로그 보안 검사 통과');
    process.exit(0);
  } catch (err) {
    console.error(`[Client Secret Guard] ERROR: ${err.message}`);
    process.exit(1);
  }
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectRun) {
  run();
}
