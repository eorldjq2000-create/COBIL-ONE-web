import { describe, expect, it } from 'vitest';
import { validateSubscriptionPayment } from './paymentValidation';

describe('paymentValidation unit tests', () => {
  const basePending = {
    type: 'subscription',
    amount: 50000,
    amount_source: 'server',
    company_code: 'COMP_A',
    uid: 'USER_1',
    status: 'PENDING',
    expires_at: new Date(Date.now() + 1800000), // 30 min future
  };

  const basePayment = {
    status: 'PAID',
    currency: 'KRW',
    amount: { total: 50000 },
    storeId: 'store_test',
  };

  it('validates correctly when all fields match', () => {
    const res = validateSubscriptionPayment(basePending, basePayment, {
      expectedStoreId: 'store_test',
      uid: 'USER_1',
      company_code: 'COMP_A',
    });
    expect(res.valid).toBe(true);
  });

  it('rejects missing or already processed pending payment', () => {
    expect(validateSubscriptionPayment(null, basePayment).error).toBe('PENDING_NOT_FOUND');
    expect(validateSubscriptionPayment({ ...basePending, status: 'SUCCESS' }, basePayment).error).toBe('ALREADY_PROCESSED');
  });

  it('rejects invalid payment type or amount_source', () => {
    expect(validateSubscriptionPayment({ ...basePending, type: 'ai_token_purchase' }, basePayment).error).toBe('INVALID_PAYMENT_TYPE');
    expect(validateSubscriptionPayment({ ...basePending, amount_source: 'client' }, basePayment).error).toBe('INVALID_AMOUNT_SOURCE');
  });

  it('rejects expired pending payment (REVIEW #13)', () => {
    const expiredPending = {
      ...basePending,
      expires_at: new Date(Date.now() - 1000), // past
    };
    const res = validateSubscriptionPayment(expiredPending, basePayment);
    expect(res.valid).toBe(false);
    expect(res.error).toBe('PAYMENT_EXPIRED');
  });

  it('rejects unpaid or wrong currency payments', () => {
    expect(validateSubscriptionPayment(basePending, { ...basePayment, status: 'FAILED' }).error).toBe('NOT_PAID');
    expect(validateSubscriptionPayment(basePending, { ...basePayment, currency: 'USD' }).error).toBe('INVALID_CURRENCY');
  });

  it('rejects mismatched storeId or amount', () => {
    expect(validateSubscriptionPayment(basePending, basePayment, { expectedStoreId: 'store_other' }).error).toBe('INVALID_STORE_ID');
    expect(validateSubscriptionPayment(basePending, { ...basePayment, amount: { total: 40000 } }).error).toBe('AMOUNT_MISMATCH');
  });

  it('rejects mismatched user or company ownership', () => {
    expect(validateSubscriptionPayment(basePending, basePayment, { uid: 'USER_HACKER' }).error).toBe('FORBIDDEN_USER');
    expect(validateSubscriptionPayment(basePending, basePayment, { company_code: 'COMP_OTHER' }).error).toBe('FORBIDDEN_COMPANY');
  });
});
