import { describe, it, expect, vi } from 'vitest';
import { applyRenewalPayment } from './applyRenewalPayment';
import { createStrictTx } from './testing/strictTx';

function assertNoDotsOrUndefined(data: any) {
  if (!data || typeof data !== 'object') return;
  for (const [key, value] of Object.entries(data)) {
    expect(key).not.toContain('.');
    expect(value).not.toBeUndefined();
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      assertNoDotsOrUndefined(value);
    }
  }
}

describe('applyRenewalPayment - RENEWAL charge_kind', () => {
  it('strictTx 하에서 모든 읽기가 쓰기 전에 발생하며 갱신 필드가 정상 반영된다', async () => {
    const mockGet = vi.fn();
    const mockUpdate = vi.fn();
    const mockSet = vi.fn();
    const tx = createStrictTx({ get: mockGet, update: mockUpdate, set: mockSet });

    const companyRef = { id: 'c1' };
    const userRef = { id: 'u1' };
    const paymentRef = { id: 'renew_123' };
    const processedRef = { id: 'renew_123' };
    const pendingRef = { id: 'renew_123' };
    const priceNoticeRef = { id: '2026-11-15' };

    const db: any = {
      collection: vi.fn((col) => {
        if (col === 'Companies') {
          return {
            doc: vi.fn().mockReturnValue({
              ...companyRef,
              collection: vi.fn((sub) => {
                if (sub === 'processedPayments') return { doc: vi.fn().mockReturnValue(processedRef) };
                if (sub === 'PriceNotices') return { doc: vi.fn().mockReturnValue(priceNoticeRef) };
                return { doc: vi.fn().mockReturnValue({}) };
              }),
            }),
          };
        }
        if (col === 'Users') return { doc: vi.fn().mockReturnValue(userRef) };
        if (col === 'payments') return { doc: vi.fn().mockReturnValue(paymentRef) };
        if (col === 'PendingPayments') return { doc: vi.fn().mockReturnValue(pendingRef) };
        return { doc: vi.fn().mockReturnValue({}) };
      }),
    };

    // Strict transaction reads:
    // 1. processedDoc
    mockGet.mockResolvedValueOnce({ exists: false });
    // 2. companyDoc
    mockGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        subscription_end_date: new Date('2026-11-15T14:59:59.999Z'),
        subscriptionStatus: 'ACTIVE',
        serviceCredits: 50000,
        billing: { auto_pay: true, attempt: 1, inflight_payment_id: 'renew_123' },
      }),
    });
    // 3. pendingDoc
    mockGet.mockResolvedValueOnce({ exists: true, data: () => ({}) });
    // 4. priceNoticeDoc
    mockGet.mockResolvedValueOnce({ exists: true, data: () => ({ status: 'CONSENTED' }) });

    const now = new Date('2026-11-14T00:00:00Z');
    const res = await applyRenewalPayment({
      db,
      tx,
      paymentId: 'renew_123',
      pendingData: {
        company_code: 'c1',
        uid: 'u1',
        amount: 20000,
        monthly_amount: 50000,
        credits_applied: 30000,
        charge_kind: 'RENEWAL',
        next_charge_lead_days: 1,
        price_notice_target: '2026-11-15',
        selectedModules: { core: true },
      },
      now,
    });

    expect(res.success).toBe(true);

    // Verify company update
    const compCall = mockUpdate.mock.calls.find((c: any) => c[0]?.id === 'c1');
    expect(compCall).toBeDefined();
    expect(compCall![1]['billing.status']).toBe('ACTIVE');
    expect(compCall![1]['billing.attempt']).toBe(0);
    expect(compCall![1]['billing.inflight_payment_id']).toBeNull();
    expect(compCall![1]['billing.locked_amount']).toBe(50000);
    expect(compCall![1].serviceCredits).toBe(20000); // 50000 - 30000

    // Verify pending payment update to SUCCESS
    const pendingCall = mockUpdate.mock.calls.find((c: any) => c[0] === pendingRef);
    expect(pendingCall).toBeDefined();
    expect(pendingCall![1].status).toBe('SUCCESS');

    // Verify price notice update to APPLIED
    const noticeCall = mockUpdate.mock.calls.find((c: any) => c[0] === priceNoticeRef);
    expect(noticeCall).toBeDefined();
    expect(noticeCall![1].status).toBe('APPLIED');

    // Verify set calls do not have dot keys or undefined
    for (const call of mockSet.mock.calls) {
      assertNoDotsOrUndefined(call[1]);
    }
  });
});
