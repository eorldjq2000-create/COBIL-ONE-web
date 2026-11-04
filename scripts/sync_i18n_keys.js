const fs = require('fs');
const path = require('path');

const koPath = path.join(__dirname, '../src/locales/ko.json');
const enPath = path.join(__dirname, '../src/locales/en.json');
const jaPath = path.join(__dirname, '../src/locales/ja.json');
const zhPath = path.join(__dirname, '../src/locales/zh.json');
const missingDir = path.join(__dirname, 'i18n');

const ko = JSON.parse(fs.readFileSync(koPath, 'utf8'));
const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));
const ja = JSON.parse(fs.readFileSync(jaPath, 'utf8'));
const zh = JSON.parse(fs.readFileSync(zhPath, 'utf8'));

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
const missingKoKeys = new Set();

for (const filePath of srcFiles) {
  if (filePath.includes('LanguageContext.tsx')) continue;
  const relPath = path.relative(path.join(__dirname, '..'), filePath).replace(/\\/g, '/');
  if (relPath.startsWith('src/app/api/')) continue;
  if (relPath.endsWith('.test.ts') || relPath.endsWith('.test.tsx') || relPath.endsWith('.spec.ts')) continue;

  const content = fs.readFileSync(filePath, 'utf8');
  if (!content.includes('useLanguage')) continue;

  const matches = content.match(/t\(['"]([^'"]+)['"]\)/g) || [];
  for (const m of matches) {
    const key = m.replace(/^t\(['"]/, '').replace(/['"]\)$/, '');
    if (key.trim().length <= 1) continue;
    if (/^https?:\/\//.test(key)) continue;
    if (key.includes('/') && !/[\uac00-\ud7a3\s]/.test(key)) continue;

    if (!ko[key]) {
      missingKoKeys.add(key);
    }
  }
}

console.log(`Found ${missingKoKeys.size} missing keys to add to ko.json...`);

for (const key of missingKoKeys) {
  ko[key] = key;
}

fs.writeFileSync(koPath, JSON.stringify(ko, null, 2), 'utf8');

if (!fs.existsSync(missingDir)) {
  fs.mkdirSync(missingDir, { recursive: true });
}

const locales = [
  { lang: 'en', dict: en },
  { lang: 'ja', dict: ja },
  { lang: 'zh', dict: zh },
];

for (const { lang, dict } of locales) {
  const missingForLang = {};
  for (const [key, koVal] of Object.entries(ko)) {
    if (!(key in dict) || /[\uac00-\ud7a3]/.test(String(dict[key]))) {
      missingForLang[key] = koVal;
    }
  }
  const outPath = path.join(missingDir, `missing-${lang}.json`);
  fs.writeFileSync(outPath, JSON.stringify(missingForLang, null, 2), 'utf8');
  console.log(`[sync_i18n_keys] Exported ${Object.keys(missingForLang).length} untranslated keys to scripts/i18n/missing-${lang}.json (did NOT pollute ${lang}.json with Korean).`);
}
