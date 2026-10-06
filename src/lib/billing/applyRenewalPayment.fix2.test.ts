import { describe, it, expect, vi } from 'vitest';
import { applyRenewalPayment } from './applyRenewalPayment';
import { createStrictTx } from './testing/strictTx';

describe('applyRenewalPayment.fix2', () => {
  it('RENEWAL 적용 시 billing.auto_pay 키 쓰기 없음 및 period_start === now', async () => {
    const mockGet = vi.fn();
    const mockUpdate = vi.fn();
    const mockSet = vi.fn();
    const tx = createStrictTx({ get: mockGet, update: mockUpdate, set: mockSet });

    const companyRef = { id: 'c1' };
    const userRef = { id: 'u1' };
    const paymentRef = { id: 'renew_123', _type: 'payment' };
    const processedRef = { id: 'proc_renew_123', _type: 'processed' };
    const pendingRef = { id: 'renew_123' };

    const db: any = {
      collection: vi.fn((col) => {
        if (col === 'Companies') {
          return {
            doc: vi.fn().mockReturnValue({
              ...companyRef,
              collection: vi.fn((sub) => ({
                doc: vi.fn().mockReturnValue(sub === 'processedPayments' ? processedRef : {}),
              })),
            }),
          };
        }
        if (col === 'Users') return { doc: vi.fn().mockReturnValue(userRef) };
        if (col === 'payments') return { doc: vi.fn().mockReturnValue(paymentRef) };
        if (col === 'PendingPayments') return { doc: vi.fn().mockReturnValue(pendingRef) };
        return { doc: vi.fn().mockReturnValue({}) };
      }),
    };

    mockGet.mockResolvedValueOnce({ exists: false }); // processedDoc
    mockGet.mockResolvedValueOnce({ // companyDoc
      exists: true,
      data: () => ({
        subscription_end_date: new Date('2026-11-20T14:59:59.999Z'),
        subscriptionStatus: 'ACTIVE',
        billing: { auto_pay: false, attempt: 1 },
      }),
    });
    mockGet.mockResolvedValueOnce({ exists: true, data: () => ({}) }); // pendingDoc

    const now = new Date('2026-11-15T00:00:00Z');
    const res = await applyRenewalPayment({
      db, tx, paymentId: 'renew_123',
      pendingData: { company_code: 'c1', uid: 'u1', amount: 30000, monthly_amount: 30000, charge_kind: 'RENEWAL', next_charge_lead_days: 1 },
      now,
    });

    expect(res.success).toBe(true);

    const compCall = mockUpdate.mock.calls.find((c: any) => c[0]?.id === 'c1');
    expect(compCall).toBeDefined();
    // billing.auto_pay 키 쓰기 없음
    expect(compCall![1]).not.toHaveProperty('billing.auto_pay');

    const paymentCall = mockSet.mock.calls.find((c: any) => c[0]?._type === 'payment');
    expect(paymentCall).toBeDefined();
    expect(paymentCall![1].period_start).toEqual(now);
  });

  it('비RENEWAL 경로에서도 payments 기록의 period_start === now', async () => {
    const mockGet = vi.fn();
    const mockUpdate = vi.fn();
    const mockSet = vi.fn();
    const tx = createStrictTx({ get: mockGet, update: mockUpdate, set: mockSet });

    const companyRef = { id: 'c2' };
    const userRef = { id: 'u2' };
    const paymentRef = { id: 'pay_normal', _type: 'payment' };
    const processedRef = { id: 'proc_normal', _type: 'processed' };

    const db: any = {
      collection: vi.fn((col) => {
        if (col === 'Companies') {
          return {
            doc: vi.fn().mockReturnValue({
              ...companyRef,
              collection: vi.fn(() => ({ doc: vi.fn().mockReturnValue(processedRef) })),
            }),
          };
        }
        if (col === 'Users') return { doc: vi.fn().mockReturnValue(userRef) };
        if (col === 'payments') return { doc: vi.fn().mockReturnValue(paymentRef) };
        return { doc: vi.fn().mockReturnValue({}) };
      }),
    };

    mockGet.mockResolvedValueOnce({ exists: false }); // processedDoc
    mockGet.mockResolvedValueOnce({ // companyDoc
      exists: true,
      data: () => ({ subscription_end_date: new Date('2026-11-10T00:00:00Z'), subscriptionStatus: 'ACTIVE' }),
    });

    const now = new Date('2026-11-15T00:00:00Z');
    const res = await applyRenewalPayment({
      db, tx, paymentId: 'pay_normal',
      pendingData: { company_code: 'c2', uid: 'u2', amount: 50000 },
      now,
    });

    expect(res.success).toBe(true);

    const paymentCall = mockSet.mock.calls.find((c: any) => c[0]?._type === 'payment');
    expect(paymentCall).toBeDefined();
    expect(paymentCall![1].period_start).toEqual(now);
  });
});
