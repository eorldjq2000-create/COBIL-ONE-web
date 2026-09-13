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

const rKoreanJsxText = />\s*[\uac00-\ud7a3][^<{]*</g;
const rKoreanPlaceholder = /placeholder=['"][^'"]*[\uac00-\ud7a3][^'"]*['"]/g;
const rKoreanTitle = /title=['"][^'"]*[\uac00-\ud7a3][^'"]*['"]/g;
const rKoreanConstObj = /const\s+\w+\s*=\s*\{[^}]*['"][\uac00-\ud7a3]/;

for (const filePath of srcFiles) {
  if (filePath.includes('LanguageContext.tsx')) continue;
  // 1. src/app/api/ 및 테스트 파일 제외
  const relPath = path.relative(path.join(__dirname, '..'), filePath).replace(/\\/g, '/');
  if (relPath.startsWith('src/app/api/')) continue;
  if (relPath.endsWith('.test.ts') || relPath.endsWith('.test.tsx') || relPath.endsWith('.spec.ts') || relPath.endsWith('.spec.tsx')) continue;

  const content = fs.readFileSync(filePath, 'utf8');

  // 검사 A: \bt\(\s*[A-Za-z_$][\w$.]*\s*\) (t(식별자) 호출 추출)
  const lines = content.split(/\r?\n/);
  lines.forEach((line, idx) => {
    const dMatches = line.match(/\bt\(\s*([A-Za-z_$][\w$.]*)\s*\)/g);
    if (dMatches) {
      for (const dm of dMatches) {
        dynamicCalls.push({ file: relPath, line: idx + 1, text: dm.trim() });
      }
    }
  });

  // 검사 B & C: .tsx 파일 대상 한글 JSX 및 한글 상수 객체 패턴 검사
  if (filePath.endsWith('.tsx')) {
    const mText = content.match(rKoreanJsxText) || [];
    const mPlaceholder = content.match(rKoreanPlaceholder) || [];
    const mTitle = content.match(rKoreanTitle) || [];
    hardcodedKoreanJsxCount += mText.length + mPlaceholder.length + mTitle.length;

    if (rKoreanConstObj.test(content)) {
      koreanObjCandidates.push(relPath);
    }
  }

  // 기존 검사: t('키값') 형태 정규식 추출 (\bt 사용으로 get('...') 등 오탐 방지)
  const matches = content.match(/\bt\(['"]([^'"]+)['"]\)/g) || [];
  for (const m of matches) {
    const key = m.replace(/^t\(['"]/, '').replace(/['"]\)$/, '');
    if (key.trim().length <= 1 || /^[^a-zA-Z0-9\uac00-\ud7a3]+$/.test(key)) continue;

    // URL 형태나 모듈 경로 형태 (한글/공백 없는 슬래시 포함 경로) 제외
    if (/^https?:\/\//.test(key)) continue;
    if (key.includes('/') && !/[\uac00-\ud7a3\s]/.test(key)) continue;
    if (IGNORED_FALLBACK_KEYS.has(key)) continue;

    if (!registeredKeys.has(key)) {
      const isDotKey = /^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9_-]+)+$/.test(key);
      const targetMap = isDotKey ? missingDotMap : missingOtherMap;
      if (!targetMap.has(key)) {
        targetMap.set(key, []);
      }
      targetMap.get(key).push(relPath);
    }
  }
}

let hasError = false;

// 1. 점(Dot) 노테이션 누락 검사 (Must be 0)
if (missingDotMap.size > 0) {
  console.error(`❌ [i18n-checker] CRITICAL: Detected ${missingDotMap.size} missing DOT-NOTATION translation keys! (Must be 0)`);
  for (const [key, files] of missingDotMap.entries()) {
    console.error(` 🚨 [DOT KEY MISSING] "${key}" (Found in ${files[0]})`);
  }
  hasError = true;
} else {
  console.log('✅ [i18n-checker] 0 dot-notation translation keys missing.');
}

// 2. 기타 누락 키 래칫 검사
if (missingOtherMap.size > maxMissingI18nKeys) {
  console.error(`❌ [i18n-checker] RATCHET EXCEEDED: Detected ${missingOtherMap.size} missing other translation keys (Max allowed: ${maxMissingI18nKeys})`);
  for (const [key, files] of missingOtherMap.entries()) {
    console.error(`  - Missing key: "${key}" (Found in ${files[0]})`);
  }
  hasError = true;
} else {
  console.log(`✅ [i18n-checker] Other missing keys count (${missingOtherMap.size}) within ratchet limit (${maxMissingI18nKeys}).`);
}

// 3. 검사 A: t(식별자) 래칫 검사
if (dynamicCalls.length > maxDynamicI18nCalls) {
  console.error(`❌ [i18n-checker] FAIL: Detected ${dynamicCalls.length} dynamic t(identifier) calls! (Max allowed: ${maxDynamicI18nCalls})`);
  for (const call of dynamicCalls) {
    console.error(`  🚨 [DYNAMIC t() CALL] ${call.file}:${call.line} -> ${call.text}`);
  }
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
  for (const file of koreanObjCandidates) {
    console.warn(`  - ${file}`);
  }
}

if (hasError) {
  process.exit(1);
}

console.log('✅ [i18n-checker] All i18n checks passed cleanly!');
process.exit(0);
