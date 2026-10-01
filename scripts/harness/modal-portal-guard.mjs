import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

function extractClassText(attr) {
  if (!attr.initializer) return '';
  const strings = [];
  function visit(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      strings.push(node.text);
    } else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      strings.push(node.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(attr.initializer);
  return strings.join(' ');
}

function isInsidePortal(node, sourceFile) {
  let curr = node.parent;
  let child = node;
  while (curr) {
    if (ts.isJsxElement(curr)) {
      const tag = curr.openingElement.tagName.getText(sourceFile);
      if (tag === 'ModalPortal' || tag.endsWith('Portal')) return true;
    }
    if (ts.isCallExpression(curr)) {
      const expText = curr.expression.getText(sourceFile);
      if (expText === 'createPortal' || expText.endsWith('.createPortal')) {
        if (curr.arguments.length > 0 && curr.arguments[0] === child) return true;
      }
    }
    child = curr;
    curr = curr.parent;
  }
  return false;
}

function findViolationsInSource(sourceText, fileName, sf) {
  const sourceFile = sf || ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const violations = [];

  function checkNode(node) {
    let attrs = null;
    let tagName = '';
    if (ts.isJsxElement(node)) {
      attrs = node.openingElement.attributes;
      tagName = node.openingElement.tagName.getText(sourceFile);
    } else if (ts.isJsxSelfClosingElement(node)) {
      attrs = node.attributes;
      tagName = node.tagName.getText(sourceFile);
    }

    if (attrs) {
      for (const prop of attrs.properties) {
        if (ts.isJsxAttribute(prop) && prop.name && prop.name.text === 'className') {
          const classText = extractClassText(prop);
          const words = new Set(classText.split(/\s+/).filter(Boolean));
          const hasFixed = words.has('fixed');
          const hasInset0 = words.has('inset-0');
          const hasTop0 = words.has('top-0');
          const hasLeft0 = words.has('left-0');
          const hasVerticalSpan = words.has('bottom-0') || words.has('h-screen') || words.has('h-full') || words.has('inset-y-0');

          if (hasFixed && (hasInset0 || (hasTop0 && hasLeft0 && hasVerticalSpan))) {
            if (tagName.startsWith('DialogPrimitive.')) {
              continue;
            }
            if (!isInsidePortal(node, sourceFile)) {
              const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
              violations.push({ line: line + 1, col: character + 1 });
            }
          }
        }
      }
    }
    ts.forEachChild(node, checkNode);
  }

  checkNode(sourceFile);
  return violations;
}

function runSelfTest() {
  const tests = [
    { name: '(1) unportaled fixed inset-0', code: '<div className="fixed inset-0" />', expectViolation: true },
    { name: '(2) inside <ModalPortal>', code: '<ModalPortal><div className="fixed inset-0" /></ModalPortal>', expectViolation: false },
    { name: '(3) inside createPortal', code: 'createPortal(<div className="fixed inset-0"/>, document.body)', expectViolation: false },
    { name: '(4) cn(\'fixed\', \'inset-0\') unportaled', code: '<div className={cn(\'fixed\', \'inset-0\')} />', expectViolation: true },
    { name: '(5) template literal fixed inset-0 unportaled', code: 'const x = "bg-black"; <div className={`fixed inset-0 ${x}`} />', expectViolation: true },
  ];

  let failed = 0;
  for (const t of tests) {
    const violations = findViolationsInSource(t.code, 'test.tsx');
    const isViolation = violations.length > 0;
    const ok = isViolation === t.expectViolation;
    if (!ok) {
      console.error(`[Modal Portal Self-Test] FAIL: ${t.name} (got violation=${isViolation}, expected=${t.expectViolation})`);
      failed++;
    }
  }

  if (failed > 0) {
    console.error(`[Modal Portal Self-Test] FAILED: ${failed} tests failed.`);
    process.exit(1);
  }
  console.log('[Modal Portal Self-Test] PASS: All 5 tests passed.');
  process.exit(0);
}

if (process.argv.includes('--self-test')) {
  runSelfTest();
}

const baselinePath = path.join(__dirname, 'modal-portal-baseline.json');
let allowedFiles = new Set();
if (fs.existsSync(baselinePath)) {
  try {
    const raw = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    allowedFiles = new Set((raw.allowedFiles || []).map((f) => f.replace(/\\/g, '/')));
  } catch (err) {
    console.error('[Modal Portal] Error reading baseline JSON:', err);
    process.exit(1);
  }
}

function collectTsx(dir) {
  const full = path.join(rootDir, dir);
  if (!fs.existsSync(full)) return [];
  const res = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      res.push(...collectTsx(p));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      res.push(p);
    }
  }
  return res;
}

const targetFiles = [...collectTsx('src/app'), ...collectTsx('src/components')];
const violations = [];
let allowedViolationsCount = 0;

for (const relPath of targetFiles) {
  const normRel = relPath.replace(/\\/g, '/');
  const fullPath = path.join(rootDir, relPath);
  const content = fs.readFileSync(fullPath, 'utf8');
  const fileViolations = findViolationsInSource(content, normRel);

  if (fileViolations.length > 0) {
    if (allowedFiles.has(normRel)) {
      allowedViolationsCount += fileViolations.length;
    } else {
      for (const v of fileViolations) {
        violations.push({ file: normRel, line: v.line, col: v.col });
      }
    }
  }
}

if (violations.length > 0) {
  console.error(`[Modal Portal] FAIL: Found ${violations.length} unportaled fixed modal element(s):`);
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line}:${v.col}`);
  }
  process.exit(1);
}

console.log(`[Modal Portal] PASS: ${targetFiles.length} files scanned, 0 unportaled modal elements (allowed baseline: ${allowedViolationsCount} in ${allowedFiles.size} files)`);
process.exit(0);
