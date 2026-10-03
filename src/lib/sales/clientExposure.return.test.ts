import { describe, expect, it } from 'vitest';
import { computeClientExposure } from './clientExposure';

describe('computeClientExposure - RETURN deduction', () => {
  it('SALE 100만원, RETURN -30만원, COLLECTION -20만원인 경우 미수 잔액은 50만원이어야 한다', () => {
    const exposure = computeClientExposure([
      { type: 'SALE', amount: 1000000 },
      { type: 'RETURN', amount: -300000 },
      { type: 'COLLECTION', amount: -200000 },
    ]);
    expect(exposure).toBe(500000);
  });

  it('반품 및 수금액이 매출액을 초과하는 경우 미수 잔액은 0이어야 한다', () => {
    const exposure = computeClientExposure([
      { type: 'SALE', amount: 500000 },
      { type: 'RETURN', amount: -400000 },
      { type: 'COLLECTION', amount: -200000 },
    ]);
    expect(exposure).toBe(0);
  });

  it('RETURN이 양수로 잘못 넘어와도 절댓값으로 안전하게 차감되어야 한다', () => {
    const exposure = computeClientExposure([
      { type: 'SALE', amount: 1000000 },
      { type: 'RETURN', amount: 300000 },
    ]);
    expect(exposure).toBe(700000);
  });
});
