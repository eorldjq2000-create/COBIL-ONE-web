import { describe, it, expect } from 'vitest';
import { buildReceiptData, formatMoney, sanitizeEmployeeName } from './receiptData.logic';
import { UNVERIFIED_DISCLAIMER } from './statementColumns';

describe('receiptData.logic', () => {
  const baseInput = {
    uid: 'emp-001',
    employee_name: '홍길동',
    year: 2026,
    monthsCount: 12,
    annual: {
      gross: 50_000_000,
      nonTaxable: 2_400_000,
      taxablePay: 47_600_000,
      pension: 2_000_000,
      health: 1_500_000,
      ltc: 190_000,
      employment: 400_000,
      incomeTaxPaid: 1_200_000,
      localTaxPaid: 120_000,
    },
    computed: {
      earnedIncomeDeduction: 12_130_000,
      personalDeduction: 1_500_000,
      insuranceDeduction: 4_090_000,
      taxBase: 29_880_000,
      calculatedTax: 3_222_000,
      taxCredits: 740_000,
      determinedTax: 2_482_000,
      determinedLocalTax: 248_200,
      paidTax: 1_200_000,
      settlement: 1_282_000,
      verified: false,
    },
  };

  it('원천징수영수증 필수 필드가 라벨+값 구조로 모두 포함되어야 한다', () => {
    const data = buildReceiptData(baseInput);

    expect(data.fieldMap.gross).toBeDefined();
    expect(data.fieldMap.gross.label).toBe('총급여');
    expect(data.fieldMap.gross.value).toBe(50_000_000);

    expect(data.fieldMap.nonTaxable.label).toBe('비과세소득');
    expect(data.fieldMap.earnedIncomeAmount.label).toBe('근로소득금액');
    expect(data.fieldMap.earnedIncomeDeduction.label).toBe('근로소득공제');
    expect(data.fieldMap.personalDeduction.label).toBe('인적공제');
    expect(data.fieldMap.taxBase.label).toBe('과세표준');
    expect(data.fieldMap.calculatedTax.label).toBe('산출세액');
    expect(data.fieldMap.taxCredits.label).toBe('세액공제');
    expect(data.fieldMap.determinedTax.label).toBe('결정세액(소득세)');
    expect(data.fieldMap.paidTax.label).toBe('기납부세액(소득세)');
    expect(data.fieldMap.settlement.label).toBe('차감징수세액(소득세)');
  });

  it('변형 입력 테스트: 환급(음수) 표시 부호와 0원이 정확히 포맷팅되어야 한다', () => {
    expect(formatMoney(0)).toBe('0원');
    expect(formatMoney(-350_000)).toBe('-350,000원');
    expect(formatMoney(1_250_000)).toBe('1,250,000원');

    const refundInput = {
      ...baseInput,
      computed: {
        ...baseInput.computed,
        determinedTax: 500_000,
        paidTax: 800_000,
        settlement: -300_000,
        localSettlement: -30_000,
      },
    };
    const refundData = buildReceiptData(refundInput);
    expect(refundData.fieldMap.settlement.value).toBe(-300_000);
    expect(refundData.fieldMap.settlement.formatted).toBe('-300,000원');
    expect(refundData.fieldMap.settlement.formatted).toContain('-');
    expect(refundData.fieldMap.totalSettlement.value).toBe(-330_000);
    expect(refundData.fieldMap.totalSettlement.formatted).toBe('-330,000원');
  });

  it('변형 입력 테스트: verified:false 시 경고 문구가 반드시 포함되어야 한다 (누락 시 실패)', () => {
    const unverifiedData = buildReceiptData({ ...baseInput, verified: false });
    expect(unverifiedData.verified).toBe(false);
    expect(unverifiedData.warningNote).toBe(UNVERIFIED_DISCLAIMER);
    expect(unverifiedData.warningNote.length).toBeGreaterThan(0);
    expect(unverifiedData.warningNote).toContain('세무사 검증 전 참고용');

    const verifiedData = buildReceiptData({ ...baseInput, verified: true, computed: { ...baseInput.computed, verified: true } });
    expect(verifiedData.verified).toBe(true);
    expect(verifiedData.warningNote).toBe('');
  });

  it('변형 입력 테스트: 주민번호 13자리가 입력 객체에 있어도 출력 결과에 0건이어야 한다', () => {
    const dirtyInput = {
      ...baseInput,
      employee_name: '홍길동 900101-1234567',
      resident_number: '9001011234567',
      rrn: '900101-1234567',
      extra_rrn: '9505051234567',
    };
    const data = buildReceiptData(dirtyInput);
    expect(data.resident_no).toBe('');

    const serialized = JSON.stringify(data);
    const rrnHyphenMatches = serialized.match(/(?<!\d)\d{6}-\d{7}(?!\d)/g) ?? [];
    const rrn13DigitsMatches = serialized.match(/(?<!\d)\d{13}(?!\d)/g) ?? [];

    expect(rrnHyphenMatches.length).toBe(0);
    expect(rrn13DigitsMatches.length).toBe(0);
  });

  it('변형 입력 테스트: 12개월 미만 직원은 별도 라벨이 표시되어야 한다', () => {
    const partialYearInput = {
      ...baseInput,
      monthsCount: 7,
      months: ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'],
    };
    const data = buildReceiptData(partialYearInput);
    expect(data.isPartialYear).toBe(true);
    expect(data.periodLabel).toContain('12개월 미만');
    expect(data.periodLabel).toContain('7개월');
    expect(data.fieldMap.period.formatted).toContain('12개월 미만');
  });

  it('sanitizeEmployeeName 유틸은 주민번호 패턴을 안전하게 제거한다', () => {
    expect(sanitizeEmployeeName('김철수 880101-1234567')).toBe('김철수');
    expect(sanitizeEmployeeName('이영희(9901011234567)')).toBe('이영희()');
    expect(sanitizeEmployeeName('')).toBe('');
  });
});
