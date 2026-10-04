import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStrictTx } from './testing/strictTx';

const mocks = vi.hoisted(() => ({ loadSeatState: vi.fn() }));
vi.mock('@/lib/billing/seatPolicy.server', () => ({ loadSeatState: mocks.loadSeatState }));

import { applySubscriptionPayment } from './applySubscriptionPayment';

describe('applySubscriptionPayment midterm / card credits', () => {
  const now = new Date('2026-10-04T00:00:00Z');
  const basePending = {
    company_code: 'COMP_A', uid: 'USER_1', amount: 2500, selectedModules: { sales: true },
    extra_seats: { sales: 1 }, seat_unit_prices: { sales: 3000 }, pricing_version: 'v1', subscription_revision: 1,
  };
  let mockDb: any, rawTx: any, mockTx: any, companyData: any, pendingDocData: any;

  const run = (pendingData: any) =>
    applySubscriptionPayment({ db: mockDb, tx: mockTx, paymentId: 'pay_1', pendingData, now, endDate: new Date('2026-11-03T00:00:00Z') });
  const companyUpdate = () => rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('Companies'))?.[1];

  beforeEach(() => {
    vi.clearAllMocks();
    companyData = { subscriptionStatus: 'ACTIVE', subscription_revision: 1, invite_quota_rev: 5, serviceCredits: 50000 };
    pendingDocData = { status: 'PENDING' };
    rawTx = {
      get: vi.fn(async (ref: any) => {
        const path = ref?.path || '';
        if (path.includes('PendingPayments')) return { exists: true, data: () => pendingDocData };
        if (path.includes('processedPayments')) return { exists: false };
        if (path.includes('Companies')) return { id: path.split('/').pop(), exists: path.includes('COMP_A'), data: () => companyData };
        if (path.includes('Users')) return { exists: true, data: () => ({ role: 'master' }) };
        return { docs: [] };
      }),
      set: vi.fn(),
      update: vi.fn(),
    };
    mockTx = createStrictTx(rawTx);
    mocks.loadSeatState.mockImplementation(async (tx: any, cc: string) => {
      const companyDoc = await tx.get({ path: `Companies/${cc}` });
      return {
        companyDoc: { id: cc, ...companyDoc }, companyData: companyDoc.data(),
        pricing: { seatIncludedSales: 5, seatPriceSales: 3000 }, users: [], invites: [],
      };
    });
    mockDb = {
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId: string) => ({
          id: docId, path: `${colName}/${docId}`,
          collection: vi.fn((subCol: string) => ({ doc: vi.fn((sId: string) => ({ id: sId, path: `${colName}/${docId}/${subCol}/${sId}` })) })),
        })),
      })),
    };
  });

  it('(a) mid_term + 미래 만료 → 회사 subscription_end_date = mid_term_end_date', async () => {
    const res = await run({ ...basePending, mid_term: true, mid_term_end_date: '2026-12-01T00:00:00.000Z' });
    expect(res.success).toBe(true);
    expect(companyUpdate().subscription_end_date).toEqual(new Date('2026-12-01T00:00:00.000Z'));
  });

  it('(b) mid_term + 과거 만료 → MIDTERM_EXPIRED_REFUND_REQUIRED, 회사 update 0회, pending 상태 기록', async () => {
    const res = await run({ ...basePending, mid_term: true, mid_term_end_date: '2026-10-01T00:00:00.000Z' });
    expect(res.success).toBe(false);
    expect(res.code).toBe('MIDTERM_EXPIRED_REFUND_REQUIRED');
    expect(companyUpdate()).toBeUndefined();
    const pendingUpdate = rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('PendingPayments'))[1];
    expect(pendingUpdate.status).toBe('MIDTERM_EXPIRED_REFUND_REQUIRED');
    expect(pendingUpdate.error).toBe('MIDTERM_EXPIRED');
  });

  it('(c) 카드 결제 pending credits_applied 30000·회사 serviceCredits 50000 → 20000', async () => {
    const res = await run({ ...basePending, credits_applied: 30000 });
    expect(res.success).toBe(true);
    expect(companyUpdate().serviceCredits).toBe(20000);
  });

  it('(d) remainingCredits 있는 pending → 기존대로 그 값', async () => {
    await run({ ...basePending, credits_applied: 30000, remainingCredits: 7000 });
    expect(companyUpdate().serviceCredits).toBe(7000);
  });

  it('(e) credits_applied 없음 → serviceCredits 를 쓰지 않음', async () => {
    await run(basePending);
    expect(companyUpdate()).not.toHaveProperty('serviceCredits');
  });
});
