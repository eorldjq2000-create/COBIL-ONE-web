const fs = require('fs');
const path = require('path');

// 1. LanguageContext.tsx / ko.json에서 사전 키 추출
const koPath = path.join(__dirname, '../src/locales/ko.json');
const koDict = JSON.parse(fs.readFileSync(koPath, 'utf8'));
const registeredKeys = new Set(Object.keys(koDict));

// 2. baseline.json에서 래칫 기준선 읽기
const baselinePath = path.join(__dirname, 'harness/baseline.json');
let maxMissingI18nKeys = Infinity;
let maxHardcodedKoreanJsx = Infinity;
let maxDynamicI18nCalls = 0;
if (fs.existsSync(baselinePath)) {
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  if (typeof baseline.maxMissingI18nKeys === 'number') {
    maxMissingI18nKeys = baseline.maxMissingI18nKeys;
  }
  if (typeof baseline.maxHardcodedKoreanJsx === 'number') {
    maxHardcodedKoreanJsx = baseline.maxHardcodedKoreanJsx;
  }
  if (typeof baseline.maxDynamicI18nCalls === 'number') {
    maxDynamicI18nCalls = baseline.maxDynamicI18nCalls;
  }
}

console.log(`[i18n-checker] Currently registered translation keys count: ${registeredKeys.size}`);
console.log(`[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): ${maxMissingI18nKeys}`);
console.log(`[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): ${maxHardcodedKoreanJsx}`);
console.log(`[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): ${maxDynamicI18nCalls}`);

// 대체(Fallback) 구문용 예외 dot 키 (PLAN.md 명시)
const IGNORED_FALLBACK_KEYS = new Set(['wh.listsMaster', 'wh.shorts', 'mod.purchase']);

// 3. src 디렉토리 내 .tsx, .ts 파일 스캔
function scanDir(dir, fileList = []) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      scanDir(filePath, fileList);
    } else if (file.endsWith('.tsx') || file.endsWith('.ts')) {
      fileList.push(filePath);
    }
  }
  return fileList;
}

const srcFiles = scanDir(path.join(__dirname, '../src'));
const missingDotMap = new Map();
const missingOtherMap = new Map();
const dynamicCalls = [];
let hardcodedKoreanJsxCount = 0;
const koreanObjCandidates = [];

const rKoreanJsxText = />\s*[^<{]*[\uac00-\ud7a3]/g;
const rKoreanAttr = /(?:aria-label|placeholder|title|alt)=(?:["'][^"']*[\uac00-\ud7a3]|(?:(?!\{\s*t\()\{[^"}>]*[\uac00-\ud7a3]))/g;
const rKoreanExpr = /\{\s*["'][^"']*[가-힣]/g;
const rKoreanConstObj = /const\s+\w+\s*=\s*\{[^}]*['"][\uac00-\ud7a3]/;

for (const filePath of srcFiles) {
  if (filePath.includes('LanguageContext.tsx')) continue;
  const relPath = path.relative(path.join(__dirname, '..'), filePath).replace(/\\/g, '/');
  if (relPath.startsWith('src/app/api/')) continue;
  if (relPath.endsWith('.test.ts') || relPath.endsWith('.test.tsx') || relPath.endsWith('.spec.ts') || relPath.endsWith('.spec.tsx')) continue;

  const content = fs.readFileSync(filePath, 'utf8');

  // 검사 A: \bt\s*\(\s*(?![\s'"]) (동적 t() 호출)
  const rDynamic = /\bt\s*\(\s*(?![\s'"])/g;
  let dMatch;
  while ((dMatch = rDynamic.exec(content)) !== null) {
    const lineNum = content.slice(0, dMatch.index).split('\n').length;
    const snippet = content.slice(dMatch.index, Math.min(dMatch.index + 50, content.length)).replace(/\r?\n/g, ' ');
    dynamicCalls.push({ file: relPath, line: lineNum, text: snippet.trim() });
  }

  // 검사 B & C: .tsx 파일 대상 한글 JSX 및 한글 상수 객체 패턴 검사
  if (filePath.endsWith('.tsx')) {
    const mText = content.match(rKoreanJsxText) || [];
    const mAttr = content.match(rKoreanAttr) || [];
    const mExpr = content.match(rKoreanExpr) || [];
    hardcodedKoreanJsxCount += mText.length + mAttr.length + mExpr.length;

    if (rKoreanConstObj.test(content)) {
      koreanObjCandidates.push(relPath);
    }
  }

  // 정적 키 추출 및 문자열 연결(+) 동적 호출 판별
  const rStatic = /\bt\s*\(\s*(['"])((?:\\.|(?!\1)[^\\])*?)\1/g;
  let sMatch;
  while ((sMatch = rStatic.exec(content)) !== null) {
    const afterQuote = content.slice(rStatic.lastIndex);
    if (/^\s*\+/.test(afterQuote)) {
      const lineNum = content.slice(0, sMatch.index).split('\n').length;
      const snippet = content.slice(sMatch.index, Math.min(sMatch.index + 50, content.length)).replace(/\r?\n/g, ' ');
      dynamicCalls.push({ file: relPath, line: lineNum, text: snippet.trim() });
      continue;
    }

    const key = sMatch[2];
    if (key.trim().length <= 1 || /^[^a-zA-Z0-9\uac00-\ud7a3]+$/.test(key)) continue;
    if (/^https?:\/\//.test(key)) continue;
    if (key.includes('/') && !/[\uac00-\ud7a3\s]/.test(key)) continue;
    if (IGNORED_FALLBACK_KEYS.has(key)) continue;

    if (!registeredKeys.has(key)) {
      const isDotKey = /^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9_-]+)+$/.test(key);
      const targetMap = isDotKey ? missingDotMap : missingOtherMap;
      if (!targetMap.has(key)) targetMap.set(key, []);
      targetMap.get(key).push(relPath);
    }
  }
}

let hasError = false;

// 0. ko.json 물음표(?) 오염 검사 (AUDFIXA)
const corruptedKo = [];
for (const [k, v] of Object.entries(koDict)) {
  if (/^\?+$/.test(k.trim())) corruptedKo.push({ key: k, reason: 'KEY_ONLY_QUESTION_MARKS' });
  else if (typeof v === 'string' && !/[\uac00-\ud7a3]/.test(v) && (v.match(/\?/g) || []).length >= 2) {
    corruptedKo.push({ key: k, reason: `VALUE_CORRUPTED_QUESTION_MARKS: "${v}"` });
  }
}
if (corruptedKo.length > 0) {
  console.error(`❌ [i18n-checker] CRITICAL: Detected ${corruptedKo.length} corrupted translation entries in ko.json!`);
  for (const item of corruptedKo) console.error(` 🚨 [CORRUPTED ENTRY] "${item.key}": ${item.reason}`);
  hasError = true;
} else {
  console.log('✅ [i18n-checker] 0 corrupted question-mark entries in ko.json.');
}

// 0-2. en/ja/zh 물음표 오염 검사 (PGR117) — ko 에 없는 ?? 키, ?? 가 든 값
for (const lang of ['en', 'ja', 'zh']) {
  const dict = JSON.parse(fs.readFileSync(path.join(__dirname, `../src/locales/${lang}.json`), 'utf8'));
  const bad = Object.entries(dict).filter(([k, v]) =>
    (k.includes('??') && !registeredKeys.has(k)) || (typeof v === 'string' && v.includes('??')));
  if (bad.length > 0) {
    console.error(`❌ [i18n-checker] CRITICAL: Detected ${bad.length} corrupted question-mark entries in ${lang}.json!`);
    for (const [k] of bad) console.error(` 🚨 [CORRUPTED ENTRY] ${lang}.json "${k}"`);
    hasError = true;
  } else {
    console.log(`✅ [i18n-checker] 0 corrupted question-mark entries in ${lang}.json.`);
  }
}

// 1. 점(Dot) 노테이션 누락 검사 (Must be 0)
if (missingDotMap.size > 0) {
  console.error(`❌ [i18n-checker] CRITICAL: Detected ${missingDotMap.size} missing DOT-NOTATION translation keys! (Must be 0)`);
  for (const [key, files] of missingDotMap.entries()) console.error(` 🚨 [DOT KEY MISSING] "${key}" (Found in ${files[0]})`);
  hasError = true;
} else {
  console.log('✅ [i18n-checker] 0 dot-notation translation keys missing.');
}

// 2. 기타 누락 키 래칫 검사
if (missingOtherMap.size > maxMissingI18nKeys) {
  console.error(`❌ [i18n-checker] RATCHET EXCEEDED: Detected ${missingOtherMap.size} missing other translation keys (Max allowed: ${maxMissingI18nKeys})`);
  for (const [key, files] of missingOtherMap.entries()) console.error(`  - Missing key: "${key}" (Found in ${files[0]})`);
  hasError = true;
} else {
  console.log(`✅ [i18n-checker] Other missing keys count (${missingOtherMap.size}) within ratchet limit (${maxMissingI18nKeys}).`);
}

// 3. 검사 A: t(식별자) 래칫 검사
if (dynamicCalls.length > maxDynamicI18nCalls) {
  console.error(`❌ [i18n-checker] FAIL: Detected ${dynamicCalls.length} dynamic t(identifier) calls! (Max allowed: ${maxDynamicI18nCalls})`);
  for (const call of dynamicCalls) console.error(`  🚨 [DYNAMIC t() CALL] ${call.file}:${call.line} -> ${call.text}`);
  hasError = true;
} else {
  console.log(`✅ [i18n-checker] Dynamic t(identifier) calls count (${dynamicCalls.length}) within ratchet limit (${maxDynamicI18nCalls}).`);
}

// 4. 검사 B: JSX 직접 한글 래칫 검사
if (hardcodedKoreanJsxCount > maxHardcodedKoreanJsx) {
  console.error(`❌ [i18n-checker] RATCHET EXCEEDED: Detected ${hardcodedKoreanJsxCount} hardcoded Korean JSX elements! (Max allowed: ${maxHardcodedKoreanJsx})`);
  hasError = true;
} else {
  console.log(`✅ [i18n-checker] Hardcoded Korean JSX count (${hardcodedKoreanJsxCount}) within ratchet limit (${maxHardcodedKoreanJsx}).`);
}

// 5. 검사 C: 한글 값 상수 객체 패턴 WARN 출력 (FAIL 아님)
if (koreanObjCandidates.length > 0) {
  console.warn(`⚠️ [i18n-checker] WARN: Detected ${koreanObjCandidates.length} candidate files defining constant objects with Korean values:`);
  for (const file of koreanObjCandidates) console.warn(`  - ${file}`);
}

if (hasError) process.exit(1);

console.log('✅ [i18n-checker] All i18n checks passed cleanly!');
process.exit(0);
