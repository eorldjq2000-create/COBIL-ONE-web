import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BILLING_CONSENT_VERSION } from '@/lib/legal/policyVersions';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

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
            id,
            get: vi.fn(async () => ({ exists: Boolean(pendingDocData), data: () => pendingDocData })),
            update: vi.fn(async (d: any) => { pendingUpdates.push(d); }),
          };
        }
        if (col === 'Companies') {
          return {
            id,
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
        return { id, get: vi.fn() };
      },
    }),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      const underlying = {
        get: vi.fn(async (ref: any) => ref.get()),
        set: vi.fn(async (ref: any, data: any) => {
          if (ref.id === 'billing') privateBillingSets.push(data);
          else if (data.billing) companySets.push(data);
        }),
        update: vi.fn(async (ref: any, data: any) => { pendingUpdates.push(data); }),
      };
      const strictTx = createStrictTx(underlying);
      return cb(strictTx);
    }),
  }),
}));

import { activateAutoPay } from './autoPayActivate';

const callActivate = (overrides: Record<string, any> = {}) => activateAutoPay({
  uid: 'user-1',
  company_code: 'COMP_1',
  userDocData: { role: 'master', company_code: 'COMP_1' },
  paymentId: 'pay-1',
  billingKey: 'bkey-new',
  consent: { version: BILLING_CONSENT_VERSION },
  ...overrides,
});

describe('activateAutoPay fix2 tests (엄격 tx 목)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isAutoPayReady.mockResolvedValue(true);
    mocks.payWithBillingKey.mockResolvedValue({ ok: true, data: undefined });
    mocks.getPayment.mockResolvedValue({
      ok: true,
      data: { status: 'PAID', currency: 'KRW', amount: { total: 25000 }, customer: { id: 'user-1' }, card_label: '신한카드(1234)' },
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

  it('이전 ACTIVE 키 old + 새 키 new -> Private/billing set 에 billing_key new 와 previous(billing_key old, status REPLACED)', async () => {
    privateBillingDocData = { billing_key: 'bkey-old', status: 'ACTIVE' };
    const res = await callActivate({ billingKey: 'bkey-new' });

    expect(res.status).toBe(200);
    expect(res.data?.auto_pay_registered).toBe(true);
    expect(privateBillingSets).toHaveLength(1);
    expect(privateBillingSets[0].billing_key).toBe('bkey-new');
    expect(privateBillingSets[0].status).toBe('ACTIVE');
    expect(privateBillingSets[0].previous).toEqual(expect.objectContaining({
      billing_key: 'bkey-old',
      status: 'REPLACED',
    }));
    expect(typeof privateBillingSets[0].previous.replaced_at).toBe('string');
  });

  it('이전 키가 같은 키면 previous 없음', async () => {
    privateBillingDocData = { billing_key: 'bkey-new', status: 'ACTIVE' };
    const res = await callActivate({ billingKey: 'bkey-new' });

    expect(res.status).toBe(200);
    expect(res.data?.auto_pay_registered).toBe(true);
    expect(privateBillingSets).toHaveLength(1);
    expect(privateBillingSets[0].billing_key).toBe('bkey-new');
    expect(privateBillingSets[0].previous).toBeUndefined();
  });

  it('ALREADY_PAID -> Companies.billing 쓰기 0, Private/billing 쓰기 0, deleteBillingKey 1회, auto_pay_registered false', async () => {
    mocks.payWithBillingKey.mockResolvedValue({ ok: false, error: 'ALREADY_PAID' });
    const res = await callActivate({ billingKey: 'bkey-new' });

    expect(res.status).toBe(200);
    expect(res.data?.auto_pay_registered).toBe(false);
    expect(companySets).toHaveLength(0);
    expect(privateBillingSets).toHaveLength(0);
    expect(mocks.deleteBillingKey).toHaveBeenCalledTimes(1);
    expect(mocks.deleteBillingKey).toHaveBeenCalledWith('bkey-new');
  });

  it('정상 결제 -> auto_pay_registered true', async () => {
    const res = await callActivate({ billingKey: 'bkey-new' });

    expect(res.status).toBe(200);
    expect(res.data?.auto_pay_registered).toBe(true);
    expect(companySets).toHaveLength(1);
    expect(companySets[0].billing.auto_pay).toBe(true);
    expect(privateBillingSets).toHaveLength(1);
  });
});
