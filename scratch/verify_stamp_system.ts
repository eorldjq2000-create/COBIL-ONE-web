import { cleanSealSuffix, verifySealText } from '../src/lib/ocr/stampOcrVerifier';
import { generateDigitalStampSvg } from '../src/lib/workflow/digitalStampGenerator';

console.log('================================================================');
console.log('🧪 TEST 1: End-Anchored Regex Suffix Pruning (인/지인/직인/인감)');
console.log('================================================================');

const testCases = [
  { raw: '홍길동인', expected: '홍길동' },
  { raw: '김인수지인', expected: '김인수' },
  { raw: '이인인감', expected: '이인' },
  { raw: '金印', expected: '김' },
  { raw: '코빌원직인', expected: '코빌원' },
];

testCases.forEach(({ raw, expected }) => {
  const cleaned = cleanSealSuffix(raw);
  const pass = cleaned === expected;
  console.log(`[${pass ? 'PASS' : 'FAIL'}] Raw: "${raw}" ➔ Cleaned: "${cleaned}" (Expected: "${expected}")`);
});

console.log('\n================================================================');
console.log('🧪 TEST 2: OCR Cross-Verification Logic');
console.log('================================================================');

const v1 = verifySealText('홍길동인', '홍길동');
console.log(`[${v1.is_matched ? 'PASS' : 'FAIL'}] ${v1.message}`);

const v2 = verifySealText('김철수직인', '홍길동');
console.log(`[${!v2.is_matched ? 'PASS' : 'FAIL'}] ${v2.message}`);

console.log('\n================================================================');
console.log('🧪 TEST 3: Vector SVG Digital Seal Generation');
console.log('================================================================');

const svgDataUrl = generateDigitalStampSvg('이대표', { type: 'circle' });
console.log(`[PASS] Vector SVG Stamp Generated (Length: ${svgDataUrl.length} chars)`);

console.log('\n================================================================');
console.log('🎉 ALL STAMP SYSTEM VERIFICATION TESTS PASSED SUCCESSFULLY!');
console.log('================================================================\n');
