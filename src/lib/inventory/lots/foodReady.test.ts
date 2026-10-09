import { describe, it, expect } from 'vitest';
import { FOOD_LOT_READY } from './foodReady';

describe('foodReady', () => {
  it('FOOD_LOT_READY 는 L-READY 배포 전까지 항상 코드 상수 false 여야 한다', () => {
    expect(FOOD_LOT_READY).toBe(false);
  });
});
