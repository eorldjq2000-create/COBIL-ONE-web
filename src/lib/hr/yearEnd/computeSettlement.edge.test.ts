import { describe, expect, it } from 'vitest';
import { computeSettlement } from './computeSettlement.logic';
import { TAX_TABLE_2026 } from './taxTable2026';
import { TaxTable } from './types';

describe('computeSettlement - 엣지 케이스 및 부양가족/자녀공제/표변조 테스트', () => {
  it('dependents_count 변형 입력(0, 1, 99, 소수, 음수)을 올바르게 처리한다', () => {
    // 0명
    const res0 = computeSettlement({ taxablePay: 30_000_000 }, { dependents_count: 0 }, TAX_TABLE_2026);
    expect(res0.personalDeduction).toBe(0);
    expect(res0.warnings.some((w) => w.includes('0명'))).toBe(true);

    // 1명
    const res1 = computeSettlement({ taxablePay: 30_000_000 }, { dependents_count: 1 }, TAX_TABLE_2026);
    expect(res1.personalDeduction).toBe(1_500_000);

    // 99명
    const res99 = computeSettlement({ taxablePay: 200_000_000 }, { dependents_count: 99 }, TAX_TABLE_2026);
    expect(res99.personalDeduction).toBe(99 * 1_500_000);

    // 소수 (2.5 -> 내림 2명)
    const resFloat = computeSettlement({ taxablePay: 30_000_000 }, { dependents_count: 2.5 }, TAX_TABLE_2026);
    expect(resFloat.personalDeduction).toBe(2 * 1_500_000);
    expect(resFloat.warnings.some((w) => w.includes('정수'))).toBe(true);

    // 음수 (-2 -> 0명 보정)
    const resNeg = computeSettlement({ taxablePay: 30_000_000 }, { dependents_count: -2 }, TAX_TABLE_2026);
    expect(resNeg.personalDeduction).toBe(0);
    expect(resNeg.warnings.some((w) => w.includes('음수'))).toBe(true);
  });

  it('children_8_20 변형 입력(0, 1, 2, 3, 10)에 따라 자녀세액공제가 차등 적용된다', () => {
    const base = { taxablePay: 60_000_000 };
    const dep = { dependents_count: 3 };

    const c0 = computeSettlement(base, { ...dep, children_8_20: 0 }, TAX_TABLE_2026);
    const c1 = computeSettlement(base, { ...dep, children_8_20: 1 }, TAX_TABLE_2026);
    const c2 = computeSettlement(base, { ...dep, children_8_20: 2 }, TAX_TABLE_2026);
    const c3 = computeSettlement(base, { ...dep, children_8_20: 3 }, TAX_TABLE_2026);
    const c10 = computeSettlement(base, { ...dep, children_8_20: 10 }, TAX_TABLE_2026);

    // 1명 25만
    expect(c1.taxCredits - c0.taxCredits).toBe(250_000);
    // 2명 55만
    expect(c2.taxCredits - c0.taxCredits).toBe(550_000);
    // 3명 95만 (55만 + 40만)
    expect(c3.taxCredits - c0.taxCredits).toBe(950_000);
    // 10명 375만 (55만 + 8 * 40만)
    expect(c10.taxCredits - c0.taxCredits).toBe(3_750_000);
  });

  it('표 구간을 변조한 테스트용 표로 같은 입력의 결과가 바뀐다 (상수 하드코딩 방지)', () => {
    const input = { taxablePay: 50_000_000 };
    const deps = { dependents_count: 1 };

    const originalRes = computeSettlement(input, deps, TAX_TABLE_2026);

    // 단일 10% 세율 및 1인당 300만원 공제로 변조한 표
    const modifiedTable: TaxTable = {
      ...TAX_TABLE_2026,
      version: '2026.custom-test',
      personalDeductionPerHead: 3_000_000,
      brackets: [
        { min: 0, max: null, rate: 0.10, progressiveDeduction: 0 },
      ],
    };

    const modifiedRes = computeSettlement(input, deps, modifiedTable);

    expect(modifiedRes.personalDeduction).toBe(3_000_000);
    expect(modifiedRes.personalDeduction).not.toBe(originalRes.personalDeduction);
    expect(modifiedRes.calculatedTax).not.toBe(originalRes.calculatedTax);
    expect(modifiedRes.determinedTax).not.toBe(originalRes.determinedTax);
  });

  it('verified:false 면 결과 객체에 verified:false 및 경고 문구가 전달된다', () => {
    const unverifiedRes = computeSettlement({ taxablePay: 30_000_000 }, { dependents_count: 1 }, TAX_TABLE_2026);
    expect(unverifiedRes.verified).toBe(false);
    expect(unverifiedRes.warnings.some((w) => w.includes('세무사 검증 전 참고용'))).toBe(true);

    const verifiedTable: TaxTable = {
      ...TAX_TABLE_2026,
      verified: true,
    };
    const verifiedRes = computeSettlement({ taxablePay: 30_000_000 }, { dependents_count: 1 }, verifiedTable);
    expect(verifiedRes.verified).toBe(true);
    expect(verifiedRes.warnings.some((w) => w.includes('세무사 검증 전 참고용'))).toBe(false);
  });
});
