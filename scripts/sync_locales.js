const fs = require('fs');
const path = require('path');

const koPath = path.join(__dirname, '../src/locales/ko.json');
const enPath = path.join(__dirname, '../src/locales/en.json');
const jaPath = path.join(__dirname, '../src/locales/ja.json');
const zhPath = path.join(__dirname, '../src/locales/zh.json');
const docPath = path.join(__dirname, '../docs/I18N_TRANSLATION_TODO.md');

const ko = JSON.parse(fs.readFileSync(koPath, 'utf8'));
const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));
const ja = JSON.parse(fs.readFileSync(jaPath, 'utf8'));
const zh = JSON.parse(fs.readFileSync(zhPath, 'utf8'));

const koKeys = Object.keys(ko);

const missingInEn = [];
const missingInJa = [];
const missingInZh = [];

for (const key of koKeys) {
  if (!(key in en)) {
    en[key] = ko[key];
    missingInEn.push(key);
  }
  if (!(key in ja)) {
    ja[key] = ko[key];
    missingInJa.push(key);
  }
  if (!(key in zh)) {
    zh[key] = ko[key];
    missingInZh.push(key);
  }
}

fs.writeFileSync(enPath, JSON.stringify(en, null, 2) + '\n', 'utf8');
fs.writeFileSync(jaPath, JSON.stringify(ja, null, 2) + '\n', 'utf8');
fs.writeFileSync(zhPath, JSON.stringify(zh, null, 2) + '\n', 'utf8');

const todoContent = `# i18n 번역 필요 목록 (I18N Translation TODO)

본 문서는 \`ko.json\`에 신규 추가되었으나 다국어(\`en.json\`, \`ja.json\`, \`zh.json\`) 번역이 아직 적용되지 않아 한국어 기본값(Fallback)으로 주입된 키 목록입니다.

- **생성 일시**: 2026-08-18 (KST)
- **EN 누락 및 폴백 주입 키 수**: ${missingInEn.length}개
- **JA 누락 및 폴백 주입 키 수**: ${missingInJa.length}개
- **ZH 누락 및 폴백 주입 키 수**: ${missingInZh.length}개

---

## 📋 번역 대상 키 목록 (총 ${Math.max(missingInEn.length, missingInJa.length, missingInZh.length)}개)

| 번호 | 사전 키 (Key) | 한국어 기본값 (ko.json) | EN 상태 | JA 상태 | ZH 상태 |
| :--- | :--- | :--- | :---: | :---: | :---: |
${koKeys
  .filter(k => missingInEn.includes(k) || missingInJa.includes(k) || missingInZh.includes(k))
  .map((k, idx) => {
    const enStatus = missingInEn.includes(k) ? '⚠️ TODO (KO 폴백)' : '✅ 완료';
    const jaStatus = missingInJa.includes(k) ? '⚠️ TODO (KO 폴백)' : '✅ 완료';
    const zhStatus = missingInZh.includes(k) ? '⚠️ TODO (KO 폴백)' : '✅ 완료';
    const escapedVal = (ko[k] || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
    const escapedKey = k.replace(/\|/g, '\\|').replace(/\n/g, ' ');
    return `| ${idx + 1} | \`${escapedKey}\` | ${escapedVal} | ${enStatus} | ${jaStatus} | ${zhStatus} |`;
  })
  .join('\n')}
`;

fs.writeFileSync(docPath, todoContent, 'utf8');

console.log(`[sync_locales] Complete!`);
console.log(` - en.json added: ${missingInEn.length} keys`);
console.log(` - ja.json added: ${missingInJa.length} keys`);
console.log(` - zh.json added: ${missingInZh.length} keys`);
console.log(` - Generated docs/I18N_TRANSLATION_TODO.md`);
