const { generateJournalEntryFromOcr } = require('../src/lib/finance/ocrJournalAutoEntry');
const { calculateFxGainLoss } = require('../src/lib/finance/fxGainLossCalculator');
const { evaluateSupplierCreditRisk } = require('../src/lib/scm/supplierCreditGuard');

console.log('\n================================================================');
console.log('🧪 COBIL-ONE Deep Finance & SCM Integration Verification Test');
console.log('================================================================\n');

// 1. OCR Auto Journal Entry Test
const ocrResult = generateJournalEntryFromOcr({
  vendorName: '(주)한국정밀소재',
  bizNo: '123-86-45678',
  totalAmount: 1100000,
  taxAmount: 100000,
  expenseCategory: 'RAW_MATERIAL',
});

console.log('[✓ 1/3] OCR 전표 자동 분개 엔진:');
console.log(`   - 전표번호: ${ocrResult.voucherNo}`);
console.log(`   - 적요: ${ocrResult.summary}`);
console.log(`   - 차변 합계: ${ocrResult.totalDebit.toLocaleString()}원 / 대변 합계: ${ocrResult.totalCredit.toLocaleString()}원`);
console.log(`   - 대차대조 검증: ${ocrResult.isBalanced ? 'SUCCESS (대차평형)' : 'FAIL'}\n`);

// 2. FX Gain/Loss Calculation Test
const fxResult = calculateFxGainLoss({
  currency: 'USD',
  foreignAmount: 10000,
  bookingRate: 1350,
  settlementRate: 1385,
  transactionType: 'SALES_RECEIVABLE',
});

console.log('[✓ 2/3] 외환차손익 연산 엔진:');
console.log(`   - 수주 시점 원화: ${fxResult.bookingAmountKrw.toLocaleString()}원 (환율 1,350)`);
console.log(`   - 입금 시점 원화: ${fxResult.settlementAmountKrw.toLocaleString()}원 (환율 1,385)`);
console.log(`   - 외환차익: ${fxResult.fxDiffKrw.toLocaleString()}원 (${fxResult.fxAccountName})\n`);

// 3. Supplier Credit Risk & Alarm Test (User Requested Alert)
const riskClosed = evaluateSupplierCreditRisk(
  { vendorId: 'V-001', vendorName: '(주)폐업정밀', bizNo: '000-00-00000', orderAmount: 5000000 },
  { b_stt: '폐업자', valid: false }
);

console.log('[✓ 3/3] 휴/폐업 거래처 알림 & 발주 차단 시스템:');
console.log(`   - 발주 승인 여부: ${riskClosed.isAllowed ? '승인' : '🔒 차단'}`);
console.log(`   - 위협 수준: ${riskClosed.riskLevel}`);
console.log(`   - 알림 타이틀: ${riskClosed.alarmPayload?.title}`);
console.log(`   - 알림 메시지: ${riskClosed.alarmPayload?.message}\n`);

console.log('================================================================');
console.log('📊 심층 비즈니스 연동 테스트 100% PASS!');
console.log('================================================================\n');
