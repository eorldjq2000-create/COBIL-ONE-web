import fs from 'fs';
import path from 'path';

const koPath = path.join(process.cwd(), 'src/locales/ko.json');
const koDict: Record<string, string> = JSON.parse(fs.readFileSync(koPath, 'utf8'));

const HANGUL_REGEX = /[가-힣]/;

// Match t("..."), name: "...", desc: "..."
const T_PATTERN = /t\(\s*(["'`])((?:\\\1|(?!\1).)+)\1\s*\)/g;
const NAME_PATTERN = /name:\s*(["'`])((?:\\\1|(?!\1).)+)\1/g;
const DESC_PATTERN = /desc:\s*(["'`])((?:\\\1|(?!\1).)+)\1/g;

function addKey(key: string) {
  const cleanKey = key.trim();
  if (cleanKey && HANGUL_REGEX.test(cleanKey)) {
    if (!koDict[cleanKey]) {
      console.log(`[New Key Found] "${cleanKey}"`);
      koDict[cleanKey] = cleanKey;
    }
  }
}

function scanFile(filePath: string) {
  const content = fs.readFileSync(filePath, 'utf8');
  let match;
  while ((match = T_PATTERN.exec(content)) !== null) addKey(match[2]);
  while ((match = NAME_PATTERN.exec(content)) !== null) addKey(match[2]);
  while ((match = DESC_PATTERN.exec(content)) !== null) addKey(match[2]);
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

console.log('Scanning code for all Korean text, t("..."), name: "...", desc: "..."...');
scanDir(path.join(process.cwd(), 'src/app'));
scanDir(path.join(process.cwd(), 'src/components'));
scanDir(path.join(process.cwd(), 'src/hooks'));

fs.writeFileSync(koPath, JSON.stringify(koDict, null, 2), 'utf8');
console.log(`Total Keys in ko.json: ${Object.keys(koDict).length}`);
