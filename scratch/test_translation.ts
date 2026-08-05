import fs from 'fs';
import path from 'path';

const koPath = path.join(process.cwd(), 'src/locales/ko.json');
const enPath = path.join(process.cwd(), 'src/locales/en.json');
const jaPath = path.join(process.cwd(), 'src/locales/ja.json');
const zhPath = path.join(process.cwd(), 'src/locales/zh.json');

const koDict = JSON.parse(fs.readFileSync(koPath, 'utf8'));
const enDict = JSON.parse(fs.readFileSync(enPath, 'utf8'));
const jaDict = JSON.parse(fs.readFileSync(jaPath, 'utf8'));
const zhDict = JSON.parse(fs.readFileSync(zhPath, 'utf8'));

const HANGUL_REGEX = /[\u3131-\u3535\uAC00-\uD7A3]/;

function isUntranslated(val: string, key: string): boolean {
  if (!val) return true;
  if (val === key && HANGUL_REGEX.test(val)) return true;
  if (HANGUL_REGEX.test(val)) return true;
  return false;
}

let untranslatedEN = 0;
let untranslatedJA = 0;
let untranslatedZH = 0;

for (const k of Object.keys(koDict)) {
  if (isUntranslated(enDict[k], k)) untranslatedEN++;
  if (isUntranslated(jaDict[k], k)) untranslatedJA++;
  if (isUntranslated(zhDict[k], k)) untranslatedZH++;
}

console.log(`Total Keys in ko.json: ${Object.keys(koDict).length}`);
console.log(`Untranslated EN keys: ${untranslatedEN} / ${Object.keys(koDict).length}`);
console.log(`Untranslated JA keys: ${untranslatedJA} / ${Object.keys(koDict).length}`);
console.log(`Untranslated ZH keys: ${untranslatedZH} / ${Object.keys(koDict).length}`);
