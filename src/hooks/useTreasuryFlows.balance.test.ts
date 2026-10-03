import { describe, expect, it } from 'vitest';
import { calculateTreasuryBalance } from './useTreasuryFlows';

describe('calculateTreasuryBalance', () => {
  it('GET openingBalance 120000 → 잔액 계산에 반영', () => {
    const openingBalance = 120000;
    const totalIn = 50000;
    const totalOut = 30000;

    const result = calculateTreasuryBalance(openingBalance, totalIn, totalOut);

    expect(result.initialBalance).toBe(120000);
    // 120,000 + 50,000 - 30,000 = 140,000
    expect(result.currentBalance).toBe(140000);
    expect(result.openingBalanceMissing).toBe(false);
  });

  it('null → 0·openingBalanceMissing true', () => {
    const openingBalance = null;
    const totalIn = 80000;
    const totalOut = 20000;

    const result = calculateTreasuryBalance(openingBalance, totalIn, totalOut);

    expect(result.initialBalance).toBe(0);
    // 0 + 80,000 - 20,000 = 60,000
    expect(result.currentBalance).toBe(60000);
    expect(result.openingBalanceMissing).toBe(true);
  });

  it('수금과 지출이 0일 때 기초잔액이 그대로 현재잔액이 됨', () => {
    const result = calculateTreasuryBalance(500000, 0, 0);
    expect(result.initialBalance).toBe(500000);
    expect(result.currentBalance).toBe(500000);
    expect(result.openingBalanceMissing).toBe(false);
  });

  it('기초잔액이 null이고 수금/지출이 없으면 0 반환 및 missing true', () => {
    const result = calculateTreasuryBalance(null, 0, 0);
    expect(result.initialBalance).toBe(0);
    expect(result.currentBalance).toBe(0);
    expect(result.openingBalanceMissing).toBe(true);
  });

  it('지출이 수금보다 클 경우 음수 잔액 정상 계산', () => {
    const result = calculateTreasuryBalance(10000, 5000, 30000);
    // 10,000 + 5,000 - 30,000 = -15,000
    expect(result.currentBalance).toBe(-15000);
    expect(result.openingBalanceMissing).toBe(false);
  });
});
