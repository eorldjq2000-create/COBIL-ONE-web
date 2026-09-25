import { describe, it, expect } from 'vitest';
import { calculateDepreciation } from './depreciationCalculator';

describe('depreciationCalculator - 법인세법 시행규칙 별표4 상각률 및 감가상각 검증', () => {
  it('정률법 상각률: 5년(0.451), 4년(0.528), 3년(0.632), 10년(0.259)', () => {
    const res5 = calculateDepreciation({
      cost: 10000000,
      salvage: 1000,
      life: 5,
      currentYear: 1,
      bookValuePrev: 10000000,
      method: 'DECLINING_BALANCE',
    });
    expect(res5.rate).toBe(0.451);
    expect(res5.depreciationAmount).toBe(4510000);

    const res4 = calculateDepreciation({
      cost: 10000000,
      salvage: 1000,
      life: 4,
      currentYear: 1,
      bookValuePrev: 10000000,
      method: 'DECLINING_BALANCE',
    });
    expect(res4.rate).toBe(0.528);
    expect(res4.depreciationAmount).toBe(5280000);

    const res3 = calculateDepreciation({
      cost: 10000000,
      salvage: 1000,
      life: 3,
      currentYear: 1,
      bookValuePrev: 10000000,
      method: 'DECLINING_BALANCE',
    });
    expect(res3.rate).toBe(0.632);
    expect(res3.depreciationAmount).toBe(6320000);

    const res10 = calculateDepreciation({
      cost: 10000000,
      salvage: 1000,
      life: 10,
      currentYear: 1,
      bookValuePrev: 10000000,
      method: 'DECLINING_BALANCE',
    });
    expect(res10.rate).toBe(0.259);
    expect(res10.depreciationAmount).toBe(2590000);
  });

  it('잔존가액이 0이어도 내용연수 10년 상각률은 0.259 (실제 잔존가액과 무관)', () => {
    const res = calculateDepreciation({
      cost: 10000000,
      salvage: 0,
      life: 10,
      currentYear: 1,
      bookValuePrev: 10000000,
      method: 'DECLINING_BALANCE',
    });
    expect(res.rate).toBe(0.259);
    expect(res.depreciationAmount).toBe(2590000);
  });

  it('정액법: 기존 계산 공식 및 값 유지 ((취득가액 - 잔존가액) / 내용연수)', () => {
    const res = calculateDepreciation({
      cost: 10000000,
      salvage: 1000000,
      life: 5,
      currentYear: 1,
      bookValuePrev: 10000000,
      method: 'STRAIGHT_LINE',
    });
    expect(res.depreciationAmount).toBe(1800000);
    expect(res.rate).toBe(0.2);
  });

  it('정률법 마지막 연차: 잔존가액을 제외한 전액 상각 (1,000원 남김)', () => {
    const res = calculateDepreciation({
      cost: 10000000,
      salvage: 0,
      life: 5,
      currentYear: 5,
      bookValuePrev: 1000000,
      method: 'DECLINING_BALANCE',
    });
    expect(res.depreciationAmount).toBe(999000);
  });

  it('bookValuePrev 가 0 이면 0 으로 둔다 (정액 cost 1000만·5년·bookValuePrev 0 → 0)', () => {
    const resStraight = calculateDepreciation({
      cost: 10000000,
      salvage: 0,
      life: 5,
      currentYear: 2,
      bookValuePrev: 0,
      method: 'STRAIGHT_LINE',
    });
    expect(resStraight.depreciationAmount).toBe(0);

    const resDeclining = calculateDepreciation({
      cost: 10000000,
      salvage: 0,
      life: 5,
      currentYear: 2,
      bookValuePrev: 0,
      method: 'DECLINING_BALANCE',
    });
    expect(resDeclining.depreciationAmount).toBe(0);
  });
});
