import { describe, expect, it } from 'vitest';
import { resolvePaymentAccount } from './paymentAccount';

describe('resolvePaymentAccount', () => {
  it('옛 계정표(102=보통예금, 103=외상매출금, 204=미지급금) → BANK 102, CARD 204, CASH 101', () => {
    const oldAccounts = [
      { code: '101', name: '현금' },
      { code: '102', name: '보통예금' },
      { code: '103', name: '외상매출금' },
      { code: '204', name: '미지급금' },
    ];

    expect(resolvePaymentAccount('BANK', oldAccounts)).toBe('102');
    expect(resolvePaymentAccount('CARD', oldAccounts)).toBe('204');
    expect(resolvePaymentAccount('CASH', oldAccounts)).toBe('101');
  });

  it('새 계정표(101=현금, 103=보통예금, 253=미지급금) → 101, 103, 253', () => {
    const newAccounts = [
      { code: '101', name: '현금' },
      { code: '103', name: '보통예금' },
      { code: '253', name: '미지급금' },
    ];

    expect(resolvePaymentAccount('CASH', newAccounts)).toBe('101');
    expect(resolvePaymentAccount('BANK', newAccounts)).toBe('103');
    expect(resolvePaymentAccount('CARD', newAccounts)).toBe('253');
  });

  it('빈 목록 또는 undefined/null → 표준 기본 코드(101, 103, 253)', () => {
    expect(resolvePaymentAccount('CASH', [])).toBe('101');
    expect(resolvePaymentAccount('BANK', [])).toBe('103');
    expect(resolvePaymentAccount('CARD', [])).toBe('253');

    expect(resolvePaymentAccount('CASH', undefined)).toBe('101');
    expect(resolvePaymentAccount('BANK', null)).toBe('103');
  });
});
