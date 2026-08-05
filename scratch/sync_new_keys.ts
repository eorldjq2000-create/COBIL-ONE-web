import fs from 'fs';
import path from 'path';

const koPath = path.join(process.cwd(), 'src/locales/ko.json');
const koDict = JSON.parse(fs.readFileSync(koPath, 'utf8'));

const HANGUL_REGEX = /[가-힣]/;
const T_PATTERN = /t\(\s*(["'`])((?:\\\1|(?!\1).)+)\1\s*\)/g;

function scanFile(filePath: string) {
  const content = fs.readFileSync(filePath, 'utf8');
  let match;
  while ((match = T_PATTERN.exec(content)) !== null) {
    const key = match[2].trim();
    if (key && HANGUL_REGEX.test(key)) {
      if (!koDict[key]) {
        console.log(`[New Key Found] "${key}"`);
        koDict[key] = key;
      }
    }
  }
}

function scanDir(dir: string) {
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      scanDir(fullPath);
    } else if (/\.(tsx|ts|js|jsx)$/.test(file)) {
      scanFile(fullPath);
    }
  }
}

console.log('Scanning code for t("...") keys...');
scanDir(path.join(process.cwd(), 'src/app'));
scanDir(path.join(process.cwd(), 'src/components'));
scanDir(path.join(process.cwd(), 'src/hooks'));

fs.writeFileSync(koPath, JSON.stringify(koDict, null, 2), 'utf8');
console.log(`Total Keys in ko.json: ${Object.keys(koDict).length}`);
