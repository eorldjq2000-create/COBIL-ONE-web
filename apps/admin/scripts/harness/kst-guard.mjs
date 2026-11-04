import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');
const baselinePath = path.join(__dirname, 'kst-baseline.json');

export function analyzeContent(content, filename = '') {
  if (filename && (filename.includes('.test.') || filename.includes('.spec.') || filename.includes('__tests__'))) {
    return { A: 0, B: 0, C: 0, details: [] };
  }
  let A = 0;
  let B = 0;
  let C = 0;
  const details = [];
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;

    // (A) toLocaleDateString / toLocaleString / toLocaleTimeString without timeZone in same line
    // Heuristic: If it is toLocaleString called on a numeric/currency value (e.g. amount, price, revenue, credits, value, arithmetic), skip it.
    if (/toLocale(Date|Time)?String\s*\(/.test(line) && !line.includes('timeZone')) {
      const isNumberToLocaleString = /toLocaleString\s*\(/.test(line) &&
        /(?:amount|price|revenue|credits|value|\/\s*\d+|\*|\b\d+\b)[^.]*\.toLocaleString/i.test(line);

      if (!isNumberToLocaleString) {
        A++;
        details.push({ type: 'A', line: lineNum, text: line.trim() });
      }
    }

    // (B) 9 * 60 * 60 * 1000 or 9 * 3600 * 1000 literal
    if (/9\s*\*\s*(?:60\s*\*\s*60|3600)\s*\*\s*1000/.test(line)) {
      B++;
      details.push({ type: 'B', line: lineNum, text: line.trim() });
    }

    // (C) JSX expression context with .toISOString()
    const isoIdx = line.indexOf('.toISOString()');
    if (isoIdx !== -1) {
      const openIdx = line.indexOf('{');
      const closeIdx = line.lastIndexOf('}');
      if (openIdx !== -1 && closeIdx !== -1 && openIdx < isoIdx && isoIdx < closeIdx) {
        C++;
        details.push({ type: 'C', line: lineNum, text: line.trim() });
      }
    }
  }

  return { A, B, C, details };
}

export function evaluateBaseline(measured, baseline) {
  const breaches = [];
  const decreasable = [];

  for (const key of ['A', 'B', 'C']) {
    const cur = measured[key] ?? 0;
    const base = baseline[key] ?? 0;
    if (cur > base) {
      breaches.push(`${key}: 실측 ${cur} > 기준선 ${base}`);
    } else if (cur < base) {
      decreasable.push(`${key}: ${cur} (기준선 ${base})`);
    }
  }

  return {
    passed: breaches.length === 0,
    breaches,
    decreasable,
  };
}

function scanDirectory(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  const list = fs.readdirSync(dir);
  for (const item of list) {
    if (item === 'node_modules' || item === '.next' || item === '.git') continue;
    const fullPath = path.join(dir, item);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      results = results.concat(scanDirectory(fullPath));
    } else if (item.endsWith('.tsx')) {
      if (!item.includes('.test.') && !item.includes('.spec.') && !fullPath.includes('__tests__')) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

export function runSelfTest() {
  console.log('[kst-guard] --self-test 실행 시작...');
  let passed = 0;
  const total = 6;

  // (1) timeZone 없는 호출 검출
  const r1 = analyzeContent('const a = d.toLocaleDateString();');
  if (r1.A === 1) { passed++; console.log('  [1/6] timeZone 없는 호출 검출: PASS'); }
  else console.error('  [1/6] timeZone 없는 호출 검출: FAIL');

  // (2) timeZone 있으면 미검출
  const r2 = analyzeContent("const a = d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });");
  if (r2.A === 0) { passed++; console.log('  [2/6] timeZone 있으면 미검출: PASS'); }
  else console.error('  [2/6] timeZone 있으면 미검출: FAIL');

  // (3) +9h 검출
  const r3 = analyzeContent('const k = new Date(d.getTime() + 9 * 60 * 60 * 1000);');
  if (r3.B === 1) { passed++; console.log('  [3/6] +9h 검출: PASS'); }
  else console.error('  [3/6] +9h 검출: FAIL');

  // (4) 기준선 초과 -> 실패
  const evalFail = evaluateBaseline({ A: 10, B: 5, C: 2 }, { A: 9, B: 5, C: 2 });
  if (!evalFail.passed) { passed++; console.log('  [4/6] 기준선 초과 -> 실패: PASS'); }
  else console.error('  [4/6] 기준선 초과 -> 실패: FAIL');

  // (5) 기준선 이하 -> 통과
  const evalPass = evaluateBaseline({ A: 9, B: 5, C: 2 }, { A: 10, B: 5, C: 2 });
  if (evalPass.passed) { passed++; console.log('  [5/6] 기준선 이하 -> 통과: PASS'); }
  else console.error('  [5/6] 기준선 이하 -> 통과: FAIL');

  // (6) 테스트 파일 제외
  const r6 = analyzeContent('const a = d.toLocaleDateString();', 'some.test.tsx');
  if (r6.A === 0 && r6.B === 0 && r6.C === 0) { passed++; console.log('  [6/6] 테스트 파일 제외: PASS'); }
  else console.error('  [6/6] 테스트 파일 제외: FAIL');

  const ok = passed === total;
  console.log(`[kst-guard self-test] ${passed}/${total} 통과 (${ok ? 'ALL PASS' : 'FAIL'})`);
  return ok;
}

function main() {
  if (process.argv.includes('--self-test')) {
    const ok = runSelfTest();
    process.exit(ok ? 0 : 1);
  }

  if (!fs.existsSync(baselinePath)) {
    console.error(`[kst-guard] Baseline file not found: ${baselinePath}`);
    process.exit(1);
  }

  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  const targetDirs = [path.join(rootDir, 'src/app'), path.join(rootDir, 'src/components')];
  const files = targetDirs.flatMap(scanDirectory);

  let measured = { A: 0, B: 0, C: 0 };
  const allDetails = [];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const result = analyzeContent(content, file);
    measured.A += result.A;
    measured.B += result.B;
    measured.C += result.C;
    if (result.details.length > 0) {
      allDetails.push({ file: path.relative(rootDir, file).replace(/\\/g, '/'), details: result.details });
    }
  }

  const evaluation = evaluateBaseline(measured, baseline);

  console.log(`[kst-guard] 실측치: A(toLocale)=${measured.A}, B(+9h)=${measured.B}, C(JSX toISO)=${measured.C}`);
  console.log(`[kst-guard] 기준선: A=${baseline.A}, B=${baseline.B}, C=${baseline.C}`);

  if (!evaluation.passed) {
    console.error('[kst-guard] FAIL: KST 래칫 기준선 초과가 발생했습니다.');
    evaluation.breaches.forEach((b) => console.error(`  ❌ ${b}`));
    process.exit(1);
  }

  if (evaluation.decreasable.length > 0) {
    console.log(`[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> ${evaluation.decreasable.join(', ')}`);
  } else {
    console.log('[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.');
  }

  process.exit(0);
}

const isMain = process.argv[1] && (
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]) ||
  process.argv[1].endsWith('kst-guard.mjs')
);

if (isMain) {
  main();
}
