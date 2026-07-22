const fs = require('fs');
const path = require('path');

// 1. LanguageContext.tsx에서 사전 키 추출
const langContextPath = path.join(__dirname, '../src/contexts/LanguageContext.tsx');
const langContent = fs.readFileSync(langContextPath, 'utf8');

const keyMatches = langContent.match(/'([^']+)'\s*:\s*'/g) || [];
const registeredKeys = new Set(
  keyMatches.map(m => m.split("'")[1])
);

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
  const content = fs.readFileSync(filePath, 'utf8');
  
  // t('키값') 형태 정규식 추출
  const matches = content.match(/t\(['"]([^'"]+)['"]\)/g) || [];
  for (const m of matches) {
    const key = m.replace(/^t\(['"]/, '').replace(/['"]\)$/, '');
    if (!registeredKeys.has(key)) {
      if (!missingMap.has(key)) {
        missingMap.set(key, []);
      }
      missingMap.get(key).push(path.relative(path.join(__dirname, '..'), filePath));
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
