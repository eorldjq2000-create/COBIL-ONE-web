import { describe, it, expect } from 'vitest';
import { calculateExpectedDeductions, evaluatePayrollDeductions } from './serverDeductions';

describe('serverDeductions', () => {
  it('프리랜서 3.3% 기대값 계산 (총지급 1,000,000 → 소득세 30,000, 지방소득세 3,000)', () => {
    const res = calculateExpectedDeductions({
      tax_type: 'FREELANCER_3_3',
      base_salary: 1000000,
      bonus: 0,
    });
    expect(res).not.toBeNull();
    expect(res?.expectedIncomeTax).toBe(30000);
    expect(res?.expectedLocalTax).toBe(3000);
    expect(res?.taxType).toBe('FREELANCER_3_3');
  });

  it('프리랜서 3.3% 일치 판정 (10원 이내 오차는 일치)', () => {
    const evalExact = evaluatePayrollDeductions({
      tax_type: 'FREELANCER_3_3',
      base_salary: 1000000,
      income_tax: 30000,
      local_tax: 3000,
    });
    expect(evalExact?.hasMismatch).toBe(false);

    const evalTolerance = evaluatePayrollDeductions({
      tax_type: 'FREELANCER_3_3',
      base_salary: 1000000,
      income_tax: 30010, // +10 KRW diff <= TOLERANCE
      local_tax: 3000,
    });
    expect(evalTolerance?.hasMismatch).toBe(false);
  });

  it('프리랜서 3.3% 불일치 판정 (> 10원 차이)', () => {
    const evalMismatch = evaluatePayrollDeductions({
      tax_type: 'FREELANCER_3_3',
      base_salary: 1000000,
      income_tax: 15000, // mismatch
      local_tax: 1500,
    });
    expect(evalMismatch?.hasMismatch).toBe(true);
    expect(evalMismatch?.diff.incomeTax).toBe(15000);
  });

  it('tax_type 없음 → 건너뜀 (null 반환)', () => {
    expect(calculateExpectedDeductions({ base_salary: 1000000 })).toBeNull();
    expect(calculateExpectedDeductions({ tax_type: '', base_salary: 1000000 })).toBeNull();
    expect(evaluatePayrollDeductions({ base_salary: 1000000 })).toBeNull();
  });

  it('알바 FOUR_INSURANCES 및 NONE → 소득세/지방소득세 기대값 0', () => {
    const resInsurance = calculateExpectedDeductions({
      tax_type: 'FOUR_INSURANCES',
      base_salary: 2000000,
    });
    expect(resInsurance?.expectedIncomeTax).toBe(0);
    expect(resInsurance?.expectedLocalTax).toBe(0);

    const resNone = calculateExpectedDeductions({
      tax_type: 'NONE',
      base_salary: 1000000,
    });
    expect(resNone?.expectedIncomeTax).toBe(0);
    expect(resNone?.expectedLocalTax).toBe(0);
  });

  it('일반 근로자 식대 20만 이하(비과세) vs 20만 초과(과세 산입)', () => {
    // 기본급 3,000,000 + 식대 200,000 → 과세급여 3,000,000
    const resUnder = calculateExpectedDeductions({
      tax_type: 'REGULAR',
      month: '2026-01',
      base_salary: 3000000,
      meals: 200000,
    });

    // 기본급 3,000,000 + 식대 300,000 → 과세급여 3,100,000 (초과 100,000원 과세)
    const resOver = calculateExpectedDeductions({
      tax_type: 'REGULAR',
      month: '2026-01',
      base_salary: 3000000,
      meals: 300000,
    });

    expect(resUnder).not.toBeNull();
    expect(resOver).not.toBeNull();
    expect(resOver!.expectedIncomeTax).toBeGreaterThan(resUnder!.expectedIncomeTax);
  });

  it('자녀공제 경계 2026-02 vs 2026-03 (2026-03 자녀공제 확대)', () => {
    const pFeb = calculateExpectedDeductions({
      tax_type: 'REGULAR',
      month: '2026-02',
      base_salary: 4000000,
      dependents: 3,
      children_8_20: 2,
    });

    const pMar = calculateExpectedDeductions({
      tax_type: 'REGULAR',
      month: '2026-03',
      base_salary: 4000000,
      dependents: 3,
      children_8_20: 2,
    });

    expect(pFeb).not.toBeNull();
    expect(pMar).not.toBeNull();
    // 2026-03부터 자녀공제액이 커지므로 소득세는 2월보다 3월이 더 적어야 함
    expect(pMar!.expectedIncomeTax).toBeLessThan(pFeb!.expectedIncomeTax);
  });

  it('연금 경계 2026-06 vs 2026-07 (연금은 관찰 대상 아님 — 소득세만 산출)', () => {
    const pJun = calculateExpectedDeductions({
      tax_type: 'REGULAR',
      month: '2026-06',
      base_salary: 3500000,
    });

    const pJul = calculateExpectedDeductions({
      tax_type: 'REGULAR',
      month: '2026-07',
      base_salary: 3500000,
    });

    expect(pJun).not.toBeNull();
    expect(pJul).not.toBeNull();
    // 소득세율표는 6월과 7월 동일하므로 소득세는 동일
    expect(pJul!.expectedIncomeTax).toBe(pJun!.expectedIncomeTax);
    expect(pJul!.expectedLocalTax).toBe(pJun!.expectedLocalTax);
  });

  it('dependents 미지정 시 기본 1 적용', () => {
    const withDefault = calculateExpectedDeductions({
      tax_type: 'REGULAR',
      month: '2026-01',
      base_salary: 3000000,
    });

    const withOne = calculateExpectedDeductions({
      tax_type: 'REGULAR',
      month: '2026-01',
      base_salary: 3000000,
      dependents: 1,
    });

    expect(withDefault?.expectedIncomeTax).toBe(withOne?.expectedIncomeTax);
  });

  it('합계형 deduction(개별 소득세 항목 없음) → hasMismatch false', () => {
    const res = evaluatePayrollDeductions({
      tax_type: 'FREELANCER_3_3',
      base_salary: 1000000,
      deduction: 33000, // only sum deduction provided
    });

    expect(res).not.toBeNull();
    expect(res?.hasMismatch).toBe(false);
  });
});
