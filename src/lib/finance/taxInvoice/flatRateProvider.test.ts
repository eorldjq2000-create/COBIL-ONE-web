import { describe, it, expect } from 'vitest';
import { createMockFlatRateProvider } from './flatRateMockProvider';

describe('FlatRateProvider (SPEC §3)', () => {
  it('은행 계좌 등록 및 해지 동작 검증', async () => {
    const provider = createMockFlatRateProvider();
    const corpNum = '1234567890';
    const account = { bankCode: '004', accountNumber: '123456789012' };

    const regRes = await provider.registerBankAccount(corpNum, account);
    expect(regRes.ok).toBe(true);
    expect(provider.registeredAccounts.has('004:123456789012')).toBe(true);

    const state = await provider.getFlatRateState(corpNum, 'BANK');
    expect(state.status).toBe('ACTIVE');
    expect(state.registeredCount).toBe(1);

    const closeRes = await provider.closeBankAccount(corpNum, account);
    expect(closeRes.ok).toBe(true);
    expect(provider.registeredAccounts.has('004:123456789012')).toBe(false);

    const stateAfter = await provider.getFlatRateState(corpNum, 'BANK');
    expect(stateAfter.status).toBe('INACTIVE');
    expect(stateAfter.registeredCount).toBe(0);
  });
});
