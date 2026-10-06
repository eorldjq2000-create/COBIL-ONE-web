import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BILLING_CONSENT_VERSION } from '@/lib/legal/policyVersions';

const mocks = vi.hoisted(() => ({
  isAutoPayReady: vi.fn(),
  payWithBillingKey: vi.fn(),
  getPayment: vi.fn(),
  deleteBillingKey: vi.fn(),
  applyVerifiedSubscriptionInTx: vi.fn(),
}));

vi.mock('@/lib/billing/autoPayFlag', () => ({ isAutoPayReady: mocks.isAutoPayReady }));
vi.mock('@/lib/billing/portoneBilling', () => ({
  payWithBillingKey: mocks.payWithBillingKey,
  getPayment: mocks.getPayment,
  deleteBillingKey: mocks.deleteBillingKey,
}));
vi.mock('@/lib/billing/applyVerifiedSubscription', () => ({
  applyVerifiedSubscriptionInTx: mocks.applyVerifiedSubscriptionInTx,
}));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { delete: () => 'FIELD_DELETE' } }));

let pendingDocData: Record<string, any> | null = null;
let companyDocData: Record<string, any> | null = null;
let privateBillingDocData: Record<string, any> | null = null;
const pendingUpdates: Record<string, any>[] = [];
const companySets: Record<string, any>[] = [];
const privateBillingSets: Record<string, any>[] = [];

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (col: string) => ({
      doc: (id: string) => {
        if (col === 'PendingPayments') {
          return {
            get: vi.fn(async () => ({ exists: Boolean(pendingDocData), data: () => pendingDocData })),
            update: vi.fn(async (d: any) => { pendingUpdates.push(d); }),
          };
        }
        if (col === 'Companies') {
          return {
            get: vi.fn(async () => ({ exists: Boolean(companyDocData), data: () => companyDocData })),
            collection: (sub: string) => ({
              doc: (_subId: string) => ({
                id: _subId,
                get: vi.fn(async () => ({ exists: Boolean(privateBillingDocData), data: () => privateBillingDocData })),
                set: vi.fn(async (d: any) => { privateBillingSets.push(d); }),
              }),
            }),
          };
        }
        return { get: vi.fn() };
      },
    }),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      const tx = {
        get: vi.fn(async (ref: any) => ref.get()),
        set: vi.fn(async (ref: any, data: any) => {
          if (ref.id === 'billing') privateBillingSets.push(data);
          else if (data.billing) companySets.push(data);
        }),
        update: vi.fn(async (ref: any, data: any) => { pendingUpdates.push(data); }),
      };
      return cb(tx);
    }),
  }),
}));

import { activateAutoPay } from './autoPayActivate';

const callActivate = (overrides: Record<string, any> = {}) => activateAutoPay({
  uid: 'user-1',
  company_code: 'COMP_1',
  userDocData: { role: 'master', company_code: 'COMP_1' },
  paymentId: 'pay-1',
  billingKey: 'bkey-1',
  consent: { version: BILLING_CONSENT_VERSION },
  ...overrides,
});

describe('activateAutoPay service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isAutoPayReady.mockResolvedValue(true);
    mocks.payWithBillingKey.mockResolvedValue({ ok: true, data: undefined });
    mocks.getPayment.mockResolvedValue({
      ok: true,
      data: { status: 'PAID', currency: 'KRW', amount: { total: 25000 }, customer: { id: 'user-1' }, card_label: '신한카드(1234)', paidAt: new Date().toISOString() },
    });
    mocks.deleteBillingKey.mockResolvedValue({ ok: true });
    mocks.applyVerifiedSubscriptionInTx.mockResolvedValue({ success: true });

    pendingDocData = {
      type: 'subscription', status: 'PENDING', amount_source: 'server', amount: 25000,
      uid: 'user-1', company_code: 'COMP_1', order_name: 'COBIL Pro 구독',
      expires_at: new Date(Date.now() + 600000).toISOString(),
    };
    companyDocData = { subscription_end_date: new Date(Date.now() + 30 * 86400000).toISOString() };
    privateBillingDocData = null;
    pendingUpdates.length = 0;
    companySets.length = 0;
    privateBillingSets.length = 0;
  });

  it('플래그 꺼짐 -> 503, PG 0, 쓰기 0', async () => {
    mocks.isAutoPayReady.mockResolvedValue(false);
    const res = await callActivate();
    expect(res.status).toBe(503);
    expect(mocks.payWithBillingKey).not.toHaveBeenCalled();
    expect(pendingUpdates).toHaveLength(0);
  });

  it('동의 버전 불일치 -> 400, PG 0, 쓰기 0', async () => {
    const res = await callActivate({ consent: { version: 'invalid-version' } });
    expect(res.status).toBe(400);
    expect(mocks.payWithBillingKey).not.toHaveBeenCalled();
    expect(pendingUpdates).toHaveLength(0);
  });

  it('남의 pending -> 403, PG 0, 쓰기 0', async () => {
    pendingDocData!.uid = 'other-user';
    const res = await callActivate();
    expect(res.status).toBe(403);
    expect(mocks.payWithBillingKey).not.toHaveBeenCalled();
  });

  it('만료 pending -> 409, PG 0, 쓰기 0', async () => {
    pendingDocData!.expires_at = new Date(Date.now() - 1000).toISOString();
    const res = await callActivate();
    expect(res.status).toBe(409);
    expect(mocks.payWithBillingKey).not.toHaveBeenCalled();
  });

  it('리스 중 두 번째 호출 -> 409, PG 0', async () => {
    pendingDocData!.pg_requested_at = new Date(Date.now() - 60000).toISOString();
    const res = await callActivate();
    expect(res.status).toBe(409);
    expect(mocks.payWithBillingKey).not.toHaveBeenCalled();
  });

  it('결제 거절(DECLINED) -> 400, 쓰기는 리스 해제만', async () => {
    mocks.payWithBillingKey.mockResolvedValue({ ok: false, error: 'DECLINED' });
    const res = await callActivate();
    expect(res.status).toBe(400);
    expect(privateBillingSets).toHaveLength(0);
    expect(pendingUpdates).toContainEqual({ pg_requested_at: 'FIELD_DELETE' });
  });

  it('성공 -> 키·billing 저장, 금액 = pending.amount', async () => {
    const res = await callActivate();
    expect(res.status).toBe(200);
    expect(privateBillingSets).toHaveLength(1);
    expect(privateBillingSets[0]).toEqual(expect.objectContaining({ billing_key: 'bkey-1', status: 'ACTIVE' }));
    expect(companySets).toHaveLength(1);
    expect(companySets[0].billing).toEqual(expect.objectContaining({ auto_pay: true, locked_amount: 25000, status: 'ACTIVE' }));
  });

  it('ALREADY_PAID -> 조회 후 적용, 키 미저장·삭제 1회', async () => {
    mocks.payWithBillingKey.mockResolvedValue({ ok: false, error: 'ALREADY_PAID' });
    const res = await callActivate();
    expect(res.status).toBe(200);
    expect(privateBillingSets).toHaveLength(0);
    expect(mocks.deleteBillingKey).toHaveBeenCalledWith('bkey-1');
  });

  it('적용 실패(*_REFUND_REQUIRED) -> 키 미저장', async () => {
    mocks.applyVerifiedSubscriptionInTx.mockResolvedValue({ success: false, code: 'PAYMENT_SUPERSEDED' });
    const res = await callActivate();
    expect(res.status).toBe(400);
    expect(privateBillingSets).toHaveLength(0);
  });
});
