const fs = require('fs');
const path = require('path');

// 1. LanguageContext.tsx / ko.json에서 사전 키 추출
const koPath = path.join(__dirname, '../src/locales/ko.json');
const koDict = JSON.parse(fs.readFileSync(koPath, 'utf8'));
const registeredKeys = new Set(Object.keys(koDict));

// 2. baseline.json에서 래칫 기준선 읽기
const baselinePath = path.join(__dirname, 'harness/baseline.json');
let maxMissingI18nKeys = Infinity;
if (fs.existsSync(baselinePath)) {
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  if (typeof baseline.maxMissingI18nKeys === 'number') {
    maxMissingI18nKeys = baseline.maxMissingI18nKeys;
  }
}

console.log(`[i18n-checker] Currently registered translation keys count: ${registeredKeys.size}`);
console.log(`[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): ${maxMissingI18nKeys}`);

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

for (const filePath of srcFiles) {
  if (filePath.includes('LanguageContext.tsx')) continue;
  // 1. src/app/api/ 및 테스트 파일 제외
  const relPath = path.relative(path.join(__dirname, '..'), filePath).replace(/\\/g, '/');
  if (relPath.startsWith('src/app/api/')) continue;
  if (relPath.endsWith('.test.ts') || relPath.endsWith('.test.tsx') || relPath.endsWith('.spec.ts') || relPath.endsWith('.spec.tsx')) continue;

  const content = fs.readFileSync(filePath, 'utf8');

  // t('키값') 형태 정규식 추출 (\bt 사용으로 get('...') 등 오탐 방지)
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

if (missingDotMap.size > 0) {
  console.error(`❌ [i18n-checker] CRITICAL: Detected ${missingDotMap.size} missing DOT-NOTATION translation keys! (Must be 0)`);
  for (const [key, files] of missingDotMap.entries()) {
    console.error(` 🚨 [DOT KEY MISSING] "${key}" (Found in ${files[0]})`);
  }
  hasError = true;
} else {
  console.log('✅ [i18n-checker] 0 dot-notation translation keys missing.');
}

if (missingOtherMap.size > maxMissingI18nKeys) {
  console.error(`❌ [i18n-checker] RATCHET EXCEEDED: Detected ${missingOtherMap.size} missing other translation keys (Max allowed: ${maxMissingI18nKeys})`);
  for (const [key, files] of missingOtherMap.entries()) {
    console.error(`  - Missing key: "${key}" (Found in ${files[0]})`);
  }
  hasError = true;
} else {
  console.log(`✅ [i18n-checker] Other missing keys count (${missingOtherMap.size}) within ratchet limit (${maxMissingI18nKeys}).`);
}

if (hasError) {
  process.exit(1);
}

console.log('✅ [i18n-checker] All i18n checks passed cleanly!');
process.exit(0);
