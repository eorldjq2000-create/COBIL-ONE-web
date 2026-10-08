import { describe, it, expect } from 'vitest';
import {
  parseSafeAmount,
  computeEmployerInsuranceShares,
  buildPremiumLedgerRow,
} from './premiumLedger.logic';

describe('premiumLedger.logic - 안전한 금액 파싱 (parseSafeAmount)', () => {
  it('문자열 금액(\'1,000\', \' 2,500,000 \')을 숫자로 정규화한다', () => {
    expect(parseSafeAmount('1,000')).toBe(1000);
    expect(parseSafeAmount(' 2,500,000 ')).toBe(2500000);
  });

  it('음수, NaN, 빈 값, 소수 등 변형 입력을 안전하게 처리한다', () => {
    expect(parseSafeAmount(-500)).toBe(0);
    expect(parseSafeAmount('-1,000')).toBe(0);
    expect(parseSafeAmount(NaN)).toBe(0);
    expect(parseSafeAmount('not-a-number')).toBe(0);
    expect(parseSafeAmount(null)).toBe(0);
    expect(parseSafeAmount(undefined)).toBe(0);
    expect(parseSafeAmount(1234.56)).toBe(1234);
    expect(parseSafeAmount('1234.56')).toBe(1234);
  });
});

describe('premiumLedger.logic - 사업주 부담금 계산 (computeEmployerInsuranceShares)', () => {
  it('2026년 기준 법정 사업주 부담금을 10원 미만 절사하여 산출한다', () => {
    const base = 3000000;
    const shares = computeEmployerInsuranceShares(base, '2026-03-01');

    // 연금: 3,000,000 * 4.75% = 142,500원
    expect(shares.pension).toBe(142500);
    // 건강: 3,000,000 * 3.595% = 107,850원
    expect(shares.health).toBe(107850);
    // 요양: 107,850 * 13.14% = 14,171.49 -> 14,170원
    expect(shares.ltc).toBe(14170);
    // 고용: 3,000,000 * 1.15% = 34,500원
    expect(shares.employment).toBe(34500);
    expect(shares.industrial).toBeNull();
  });

  it('기준 보수월액이 0 이하이면 전부 0을 반환한다', () => {
    const shares = computeEmployerInsuranceShares(0, '2026-03-01');
    expect(shares).toEqual({
      pension: 0,
      health: 0,
      ltc: 0,
      employment: 0,
      industrial: null,
    });
  });
});

describe('premiumLedger.logic - 장부 행 빌더 (buildPremiumLedgerRow)', () => {
  it('정상 급여 문서로부터 장부 행을 생성한다', () => {
    const doc = {
      month: '2026-03',
      uid: 'emp-01',
      insurable_base: 3000000,
      national_pension: 142500,
      health_insurance: 107850,
      long_term_care: 14170,
      employment_insurance: 27000, // 근로자 실업급여 0.9% = 27,000
      branch_uid: 'br-01',
    };

    const row = buildPremiumLedgerRow(doc);
    expect(row).not.toBeNull();
    expect(row?.month).toBe('2026-03');
    expect(row?.uid).toBe('emp-01');
    expect(row?.payroll_id).toBe('2026-03_emp-01');
    expect(row?.insurable_base).toBe(3000000);
    expect(row?.worker).toEqual({
      pension: 142500,
      health: 107850,
      ltc: 14170,
      employment: 27000,
    });
    expect(row?.verified).toBe(false);
    expect(row?.mismatch_flags).toEqual([]);
  });

  it('is_external===true 이거나 알바/프리랜서 세목은 null을 반환한다', () => {
    const baseDoc = {
      month: '2026-03',
      uid: 'emp-02',
      insurable_base: 2000000,
    };

    expect(buildPremiumLedgerRow({ ...baseDoc, is_external: true })).toBeNull();
    expect(buildPremiumLedgerRow({ ...baseDoc, tax_type: 'FREELANCER_3_3' })).toBeNull();
    expect(buildPremiumLedgerRow({ ...baseDoc, tax_type: 'FOUR_INSURANCES' })).toBeNull();
    expect(buildPremiumLedgerRow({ ...baseDoc, tax_type: 'PART_TIME_EMPLOYMENT' })).toBeNull();
    expect(buildPremiumLedgerRow({ ...baseDoc, tax_type: '3.3%' })).toBeNull();
  });

  it('문서의 근로자분과 법정 재계산액 차이가 10원 초과 시 WORKER_AMOUNT_DIFF 플래그가 붙는다', () => {
    const docWithDiff = {
      month: '2026-03',
      uid: 'emp-03',
      insurable_base: 3000000,
      national_pension: 130000, // 142,500원 대비 > 10원 차이
      health_insurance: 107850,
      long_term_care: 14170,
      employment_insurance: 27000,
    };

    const row = buildPremiumLedgerRow(docWithDiff);
    expect(row?.mismatch_flags).toContain('WORKER_AMOUNT_DIFF');
  });

  it('문서의 근로자분과 법정 재계산액 차이가 10원 이내이면 플래그가 붙지 않는다', () => {
    const docWithSmallDiff = {
      month: '2026-03',
      uid: 'emp-04',
      insurable_base: 3000000,
      national_pension: 142505, // 5원 차이 (<= 10원)
      health_insurance: 107850,
      long_term_care: 14170,
      employment_insurance: 27000,
    };

    const row = buildPremiumLedgerRow(docWithSmallDiff);
    expect(row?.mismatch_flags).not.toContain('WORKER_AMOUNT_DIFF');
  });
});
