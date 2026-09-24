import { describe, it, expect } from 'vitest';
import { shouldShowTreasuryAlert } from './treasuryAlertRule';

describe('shouldShowTreasuryAlert', () => {
  it('잔액 0 -> false', () => {
    expect(shouldShowTreasuryAlert({ currentBalance: 0, loading: false })).toBe(false);
  });

  it('잔액 1,000 -> false', () => {
    expect(shouldShowTreasuryAlert({ currentBalance: 1000, loading: false })).toBe(false);
  });

  it('잔액 -1 -> true', () => {
    expect(shouldShowTreasuryAlert({ currentBalance: -1, loading: false })).toBe(true);
  });

  it('loading true + 잔액 -1 -> false', () => {
    expect(shouldShowTreasuryAlert({ currentBalance: -1, loading: true })).toBe(false);
  });

  it('신규 회사(잔액=초기잔액, 입출 0) -> false', () => {
    const initialBalance = 5000000;
    expect(shouldShowTreasuryAlert({ currentBalance: initialBalance, loading: false })).toBe(false);
  });
});
