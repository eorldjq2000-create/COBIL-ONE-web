import { describe, expect, it } from 'vitest';
import { computeSettlement } from './computeSettlement.logic';
import { TAX_TABLE_2026 } from './taxTable2026';

describe('computeSettlement - 지방소득세 기납부 및 차감징수세액 테스트', () => {
  it('지방소득세 기납부액 입력이 있는 경우 입력값을 그대로 반영한다', () => {
    const res = computeSettlement(
      { taxablePay: 50_000_000, paidTax: 1_000_000, localTaxPaid: 85_000 },
      { dependents_count: 1 },
      TAX_TABLE_2026
    );
    expect(res.localTaxPaid).toBe(85_000);
    expect(res.warnings.some((w) => w.includes('지방소득세 기납부액 미입력'))).toBe(false);
    expect(res.localSettlement).toBe(res.determinedLocalTax - 85_000);
  });

  it('지방소득세 기납부액이 미입력된 경우 소득세 기납부의 10%로 추정하고 경고를 반환한다', () => {
    const paidTax = 1_234_567;
    const res = computeSettlement(
      { taxablePay: 50_000_000, paidTax },
      { dependents_count: 1 },
      TAX_TABLE_2026
    );
    const expectedEstimated = Math.floor((Math.floor(paidTax) * 0.1) / 10) * 10;
    expect(res.localTaxPaid).toBe(expectedEstimated);
    expect(res.warnings).toContain('지방소득세 기납부액 미입력 — 소득세 기납부의 10%로 추정');
    expect(res.localSettlement).toBe(res.determinedLocalTax - expectedEstimated);
  });

  it('지방소득세 기납부액이 음수로 입력된 경우 0으로 보정하고 경고를 반환한다', () => {
    const res = computeSettlement(
      { taxablePay: 50_000_000, paidTax: 500_000, localTaxPaid: -30_000 },
      { dependents_count: 1 },
      TAX_TABLE_2026
    );
    expect(res.localTaxPaid).toBe(0);
    expect(res.warnings.some((w) => w.includes('지방소득세 기납부액은 음수일 수 없습니다: -30000'))).toBe(true);
    expect(res.localSettlement).toBe(res.determinedLocalTax);
  });

  it('기납부 지방소득세가 결정 지방소득세보다 큰 경우 음수 환급으로 계산된다', () => {
    const res = computeSettlement(
      { taxablePay: 30_000_000, paidTax: 2_000_000, localTaxPaid: 500_000 },
      { dependents_count: 1 },
      TAX_TABLE_2026
    );
    expect(res.localSettlement).toBeLessThan(0);
    expect(res.localSettlement).toBe(res.determinedLocalTax - 500_000);
  });

  it('결정세액이 0원이면 지방소득세 결정세액도 0원이다', () => {
    const res = computeSettlement(
      { gross: 0 },
      { dependents_count: 1 },
      TAX_TABLE_2026
    );
    expect(res.determinedTax).toBe(0);
    expect(res.determinedLocalTax).toBe(0);
  });

  it('기존 필드 값(소득세 결정세액, 차감징수세액 등)이 1차 계산과 완벽히 동일하다', () => {
    const input = {
      taxablePay: 45_000_000,
      paidTax: 1_200_000,
      pension: 2_025_000,
      health: 1_597_500,
      ltc: 206_230,
      employment: 405_000,
    };
    const deps = { dependents_count: 2, children_8_20: 1 };
    const res = computeSettlement(input, deps, TAX_TABLE_2026);

    expect(res.earnedIncomeDeduction).toBe(12_000_000);
    expect(res.personalDeduction).toBe(3_000_000);
    expect(res.insuranceDeduction).toBe(4_233_730);
    expect(res.taxBase).toBe(25_766_270);
    expect(res.calculatedTax).toBeGreaterThan(0);
    expect(res.taxCredits).toBeGreaterThan(0);
    expect(res.determinedTax).toBe(Math.max(0, res.calculatedTax - res.taxCredits));
    expect(res.paidTax).toBe(1_200_000);
    expect(res.settlement).toBe(res.determinedTax - res.paidTax);

    expect(res.localTaxPaid).toBe(120_000);
    expect(res.localSettlement).toBe(res.determinedLocalTax - res.localTaxPaid);
  });
});
