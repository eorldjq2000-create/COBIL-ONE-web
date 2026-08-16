const fs = require('fs');
const path = require('path');

// 1. LanguageContext.tsx에서 사전 키 추출
const koPath = path.join(__dirname, '../src/locales/ko.json');
const koDict = JSON.parse(fs.readFileSync(koPath, 'utf8'));
const registeredKeys = new Set(Object.keys(koDict));

console.log(`[i18n-checker] Currently registered translation keys count: ${registeredKeys.size}`);

// 2. src 디렉토리 내 .tsx, .ts 파일 스캔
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
const missingMap = new Map();

for (const filePath of srcFiles) {
  if (filePath.includes('LanguageContext.tsx')) continue;
  // 1. src/app/api/ 및 테스트 파일 제외
  const relPath = path.relative(path.join(__dirname, '..'), filePath).replace(/\\/g, '/');
  if (relPath.startsWith('src/app/api/')) continue;
  if (relPath.endsWith('.test.ts') || relPath.endsWith('.test.tsx') || relPath.endsWith('.spec.ts') || relPath.endsWith('.spec.tsx')) continue;

  const content = fs.readFileSync(filePath, 'utf8');

  // 2. 파일 내용에 useLanguage import가 없는 파일 제외
  if (!content.includes('useLanguage')) continue;
  
  // t('키값') 형태 정규식 추출
  const matches = content.match(/t\(['"]([^'"]+)['"]\)/g) || [];
  for (const m of matches) {
    const key = m.replace(/^t\(['"]/, '').replace(/['"]\)$/, '');
    if (key.trim().length <= 1 || /^[^a-zA-Z0-9\uac00-\ud7a3]+$/.test(key)) continue;

    // 3. URL 형태나 모듈 경로 형태 (한글/공백 없는 슬래시 포함 경로) 제외
    if (/^https?:\/\//.test(key)) continue;
    if (key.includes('/') && !/[\uac00-\ud7a3\s]/.test(key)) continue;

    if (!registeredKeys.has(key)) {
      if (!missingMap.has(key)) {
        missingMap.set(key, []);
      }
      missingMap.get(key).push(relPath);
    }
  }
}

if (missingMap.size === 0) {
  console.log('✅ [i18n-checker] All t(...) translation keys are registered cleanly in LanguageContext.tsx!');
  process.exit(0);
} else {
  console.warn(`⚠️ [i18n-checker] Detected ${missingMap.size} missing translation keys:`);
  for (const [key, files] of missingMap.entries()) {
    console.warn(` - Key: "${key}" (Found in ${files[0]})`);
  }
  process.exit(0);
}
