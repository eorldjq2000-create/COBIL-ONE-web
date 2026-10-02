import { describe, expect, it } from 'vitest';
import { computeClientExposure } from './clientExposure';

describe('computeClientExposure', () => {
  it('빈 원장 내역이면 미수 0을 반환한다', () => {
    expect(computeClientExposure([])).toBe(0);
  });

  it('SALE 내역만 있을 경우 총합이 현재 미수가 된다', () => {
    const entries = [
      { type: 'SALE', amount: 1000000 },
      { type: 'SALE', amount: 500000 },
    ];
    expect(computeClientExposure(entries)).toBe(1500000);
  });

  it('SALE과 COLLECTION이 혼합된 경우 차감되어 순 미수가 계산된다', () => {
    const entries = [
      { type: 'SALE', amount: 2000000 },
      { type: 'COLLECTION', amount: -800000 },
      { type: 'SALE', amount: 300000 },
    ];
    // 2,300,000 - 800,000 = 1,500,000
    expect(computeClientExposure(entries)).toBe(1500000);
  });

  it('수금액(COLLECTION)이 양수로 들어와도 절댓값으로 차감된다', () => {
    const entries = [
      { type: 'SALE', amount: 1000000 },
      { type: 'COLLECTION', amount: 400000 },
    ];
    expect(computeClientExposure(entries)).toBe(600000);
  });

  it('수금 초과 시 음수 미수는 0으로 보정된다', () => {
    const entries = [
      { type: 'SALE', amount: 1000000 },
      { type: 'COLLECTION', amount: -1500000 },
    ];
    // 1,000,000 - 1,500,000 = -500,000 -> 0
    expect(computeClientExposure(entries)).toBe(0);
  });

  it('유효하지 않거나 누락된 항목을 안전하게 처리한다', () => {
    const entries = [
      null,
      undefined,
      { type: 'OTHER', amount: 500000 },
      { type: 'SALE', amount: NaN },
      { type: 'SALE', amount: 700000 },
    ];
    expect(computeClientExposure(entries)).toBe(700000);
  });
});
