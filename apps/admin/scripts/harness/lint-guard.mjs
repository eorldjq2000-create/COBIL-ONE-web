import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

const eslintConfigPath = path.join(rootDir, '.eslintrc.json');
const baselinePath = path.join(__dirname, 'lint-baseline.json');

if (!fs.existsSync(eslintConfigPath)) {
  console.error(`[Lint Guard] ESLint config not found: ${eslintConfigPath}`);
  process.exit(1);
}

if (!fs.existsSync(baselinePath)) {
  console.error(`[Lint Guard] Baseline file not found: ${baselinePath}`);
  process.exit(1);
}

const eslintConfig = JSON.parse(fs.readFileSync(eslintConfigPath, 'utf8'));
const baselineData = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const maxAllowed = baselineData.maxViolations ?? 0;

// Parse restricted identifiers from .eslintrc.json
const restrictedRules = new Map();
const syntaxRules = eslintConfig.rules?.['no-restricted-syntax'];
if (Array.isArray(syntaxRules)) {
  for (const item of syntaxRules) {
    if (typeof item === 'object' && item.selector) {
      const match = item.selector.match(/^Identifier\[name=['"]([^'"]+)['"]\]$/);
      if (match) {
        restrictedRules.set(match[1], item.message || `Restricted identifier '${match[1]}'`);
      }
    }
  }
}

const ignoreDirs = new Set(['node_modules', '.next', 'dist', 'coverage', '.git', '.unlazy', '_batch', '_prod_batches', 'scratch']);

function findFiles(dir) {
  let files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignoreDirs.has(entry.name) || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files = files.concat(findFiles(full));
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

const files = findFiles(rootDir);
const violations = [];

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true);

  function walk(node) {
    if (node.kind === ts.SyntaxKind.Identifier && restrictedRules.has(node.text)) {
      const { line, character } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      const relPath = path.relative(rootDir, file).replace(/\\/g, '/');
      violations.push({
        file: relPath,
        line: line + 1,
        column: character + 1,
        name: node.text,
        message: restrictedRules.get(node.text),
      });
    }
    ts.forEachChild(node, walk);
  }
  walk(sf);
}

const totalCount = violations.length;
console.log(`[Lint Guard] ESLint 규칙 위반 발견 건수: ${totalCount} (허용 기준선: ${maxAllowed})`);

if (totalCount > maxAllowed) {
  console.error(`❌ [Lint Guard] FAIL: 위반 건수(${totalCount})가 기준선(${maxAllowed})을 초과했습니다.`);
  const sample = violations.slice(0, 20);
  for (const v of sample) {
    console.error(`  - ${v.file}:${v.line}:${v.column} [${v.name}] ${v.message}`);
  }
  if (violations.length > 20) {
    console.error(`  ... 외 ${violations.length - 20}건 추가 위반`);
  }
  process.exit(1);
}

if (totalCount < maxAllowed) {
  console.log(`[Lint Guard] PASS: 기준선을 ${totalCount}로 낮출 수 있습니다. (현재: ${totalCount} / 기존: ${maxAllowed})`);
} else {
  console.log('[Lint Guard] PASS: 린트 래칫 기준선 검사를 통과했습니다.');
}

process.exit(0);
