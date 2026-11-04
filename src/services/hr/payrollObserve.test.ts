import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => {
  const reportError = vi.fn();
  return { reportError };
});

vi.mock('@/lib/logger', () => ({
  reportError: mocks.reportError,
}));

import { payrollObserve } from './payrollObserve';

describe('payrollObserve service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('프리랜서 3.3% 일치 시 reportError 미호출', async () => {
    const res = await payrollObserve('COMP_1', {
      tax_type: 'FREELANCER_3_3',
      employee_name: '홍길동',
      month: '2026-01',
      base_salary: 1000000,
      income_tax: 30000,
      local_tax: 3000,
    });

    expect(res).not.toBeNull();
    expect(res?.hasMismatch).toBe(false);
    expect(mocks.reportError).not.toHaveBeenCalled();
  });

  it('프리랜서 3.3% 불일치 시 reportError 호출', async () => {
    const res = await payrollObserve('COMP_1', {
      tax_type: 'FREELANCER_3_3',
      employee_name: '홍길동',
      month: '2026-01',
      base_salary: 1000000,
      income_tax: 10000, // mismatch
      local_tax: 1000,
    });

    expect(res).not.toBeNull();
    expect(res?.hasMismatch).toBe(true);
    expect(mocks.reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('[PAYROLL_DEDUCTION_MISMATCH]'),
      }),
      expect.objectContaining({
        action: 'PAYROLL_DEDUCTION_OBSERVE',
        severity: 'WARN',
      })
    );
  });

  it('tax_type 없음 시 건너뜀 (reportError 미호출)', async () => {
    const res = await payrollObserve('COMP_1', {
      employee_name: '이순신',
      base_salary: 2000000,
    });

    expect(res).toBeNull();
    expect(mocks.reportError).not.toHaveBeenCalled();
  });

  it('일반 근로자 식대 20만 이하 vs 초과 계산 관찰', async () => {
    const resUnder = await payrollObserve('COMP_1', {
      tax_type: 'REGULAR',
      month: '2026-01',
      base_salary: 3000000,
      meals: 200000,
    });
    const resOver = await payrollObserve('COMP_1', {
      tax_type: 'REGULAR',
      month: '2026-01',
      base_salary: 3000000,
      meals: 300000,
    });

    expect(resUnder?.expectedIncomeTax).toBeDefined();
    expect(resOver?.expectedIncomeTax).toBeDefined();
    expect(resOver!.expectedIncomeTax).toBeGreaterThan(resUnder!.expectedIncomeTax);
  });

  it('자녀공제 경계 2026-02 vs 2026-03 검증', async () => {
    const resFeb = await payrollObserve('COMP_1', {
      tax_type: 'REGULAR',
      month: '2026-02',
      base_salary: 4000000,
      dependents: 3,
      children_8_20: 2,
    });
    const resMar = await payrollObserve('COMP_1', {
      tax_type: 'REGULAR',
      month: '2026-03',
      base_salary: 4000000,
      dependents: 3,
      children_8_20: 2,
    });

    expect(resMar!.expectedIncomeTax).toBeLessThan(resFeb!.expectedIncomeTax);
  });

  it('연금 경계 2026-06 vs 2026-07 (연금 변동 무관)', async () => {
    const resJun = await payrollObserve('COMP_1', {
      tax_type: 'REGULAR',
      month: '2026-06',
      base_salary: 3500000,
    });
    const resJul = await payrollObserve('COMP_1', {
      tax_type: 'REGULAR',
      month: '2026-07',
      base_salary: 3500000,
    });

    expect(resJul!.expectedIncomeTax).toBe(resJun!.expectedIncomeTax);
  });

  it('dependents 미지정 시 기본 1 적용', async () => {
    const res = await payrollObserve('COMP_1', {
      tax_type: 'REGULAR',
      month: '2026-01',
      base_salary: 3000000,
    });
    expect(res?.expectedIncomeTax).toBeGreaterThan(0);
  });

  it('구형 문서 PUT: tax_type 없거나 불완전 필드 시 에러 없이 처리', async () => {
    const resOld = await payrollObserve('COMP_1', {
      payrollId: 'pay_old_1',
      base_salary: 2000000,
    });
    expect(resOld).toBeNull();
    expect(mocks.reportError).not.toHaveBeenCalled();
  });

  it('합계형 deduction (개별 세액 항목 부재) 시 reportError 미호출', async () => {
    const res = await payrollObserve('COMP_1', {
      tax_type: 'FREELANCER_3_3',
      base_salary: 1000000,
      deduction: 33000,
    });
    expect(res?.hasMismatch).toBe(false);
    expect(mocks.reportError).not.toHaveBeenCalled();
  });

  it('reportError가 예외를 던져도 payrollObserve는 throw하지 않음 (try/catch)', async () => {
    mocks.reportError.mockImplementation(() => {
      throw new Error('Logger network failure');
    });

    await expect(
      payrollObserve('COMP_1', {
        tax_type: 'FREELANCER_3_3',
        base_salary: 1000000,
        income_tax: 999, // mismatch
      })
    ).resolves.not.toThrow();
  });
});
