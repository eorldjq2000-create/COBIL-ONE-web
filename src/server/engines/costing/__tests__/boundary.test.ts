import { describe, expect, it } from 'vitest';
import { calculateVariance } from '../calcVariance';
import { laborAmount, unitAmount } from '../calcMoney';

const standard = { quantity: '1', material: '0', labor: '0', overhead: '0', minutes: '0', rate: '0' };
const actual = { material: BigInt(0), minutes: '0', rate: '0', overhead: BigInt(0) };

describe('costing rejected quantities and standard inputs', () => {
  it('rejects negative standard time and rates even when actual costs are zero', () => {
    expect(() => calculateVariance({ ...standard, minutes: '-1' }, actual)).toThrow(RangeError);
    expect(() => calculateVariance({ ...standard, rate: '-1' }, actual)).toThrow(RangeError);
  });

  it('rejects zero/negative production, negative cost and excess precision', () => {
    for (const quantity of ['0', '-1']) {
      expect(() => calculateVariance({ ...standard, quantity }, actual)).toThrow(RangeError);
    }
    expect(() => calculateVariance(standard, { ...actual, material: BigInt(-1) })).toThrow(RangeError);
    expect(() => unitAmount('1.00001', '1')).toThrow(RangeError);
    expect(() => laborAmount('-0.0001', '1')).toThrow(RangeError);
  });

  it('rounds sub-won labor and decimal unit prices exactly', () => {
    expect(laborAmount('0.5', '60')).toBe(BigInt(1));
    expect(laborAmount('0.4999', '60')).toBe(BigInt(0));
    expect(unitAmount('0.5', '1')).toBe(BigInt(1));
    expect(unitAmount('0.4999', '1')).toBe(BigInt(0));
  });
});
