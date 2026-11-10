import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BILLING_CONSENT_VERSION } from '@/lib/legal/policyVersions';
import { BILLING_POLICY_DEFAULTS } from '@/lib/billing/billingPolicy';
import { activateAutoPay } from './autoPayActivate';
import { processDueRenewal } from './renewalCharge';

const mocks = vi.hoisted(() => ({ pay: vi.fn(), db: undefined as unknown }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mocks.db }));
vi.mock('@/lib/billing/autoPayFlag', () => ({ isAutoPayReady: async () => true }));
vi.mock('@/lib/billing/portoneBilling', () => ({
  payWithBillingKey: mocks.pay, getPayment: async () => ({ ok: false }), deleteBillingKey: vi.fn(),
}));

function createDb(orderName?: string) {
  const pending = {
    type: 'subscription', status: 'PENDING', amount_source: 'server', amount: 25000,
    company_code: 'C1', uid: 'U1', order_name: orderName,
  };
  const company = {
    get: async () => ({ data: () => ({ billing: { auto_pay: true } }) }),
    collection: (name: string) => ({ doc: () => ({
      get: async () => name === 'Private'
        ? { data: () => ({ billing_key: 'test-only', customer_id: 'U1' }) }
        : { exists: false },
    }) }),
  };
  const db = {
    collection: (col: string) => ({ doc: () => col === 'Companies' ? company
      : col === 'SystemConfig' ? { get: async () => ({ data: () => ({ priceCore: 25000 }) }) }
      : { get: async () => ({ exists: false, data: () => pending }) },
    }),
    runTransaction: async (callback: (tx: unknown) => unknown) => callback({
      get: async (ref: { get: () => unknown }) => ref.get(),
      update: vi.fn(), create: vi.fn(),
    }),
  };
  // 활성화 조회와 갱신 중복검사는 서로 다른 결제 건이다.
  return { ...db, collection: (col: string) => col === 'PendingPayments'
    ? { doc: (id: string) => ({ get: async () => ({ exists: id === 'pay', data: () => pending }) }) }
    : db.collection(col) };
}

describe('PG 주문명 화이트라벨', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.pay.mockResolvedValue({ ok: true }); });
  afterEach(() => vi.unstubAllEnvs());

  it.each([['납품사', undefined, '납품사 정기구독 결제'],
    ['납품사', '개별 주문명', '개별 주문명']])('최초 결제는 설정·기존 주문명을 사용한다 #%#', async (shop, order, expected) => {
    vi.stubEnv('BILLING_SHOP_NAME', shop);
    mocks.db = createDb(order);
    await activateAutoPay({
      uid: 'U1', company_code: 'C1', userDocData: { role: 'master', company_code: 'C1' },
      paymentId: 'pay', billingKey: 'test-only', consent: { version: BILLING_CONSENT_VERSION },
    });
    expect(mocks.pay).toHaveBeenCalledExactlyOnceWith('pay', {
      billingKey: 'test-only', orderName: expected, customerId: 'U1', amount: 25000,
    });
  });

  it('갱신은 같은 상점명 설정을 사용하고 청구금액을 유지한다', async () => {
    vi.stubEnv('BILLING_SHOP_NAME', '납품사');
    const result = await processDueRenewal('C1', {
      billing: { auto_pay: true, next_charge_on: '2026-11-10', locked_amount: 25000 },
      activeModules: { core: { status: 'ACTIVE' } },
    }, BILLING_POLICY_DEFAULTS, '2026-11-10', new Date('2026-11-10T00:00:00Z'), createDb() as never);
    expect(result).toEqual({ handled: 'INFLIGHT_KEPT', pgCalled: true });
    expect(mocks.pay).toHaveBeenCalledOnce();
    expect(mocks.pay.mock.calls[0][1]).toEqual({
      billingKey: 'test-only', orderName: '납품사 정기구독 갱신', customerId: 'U1', amount: 25000,
    });
  });
});
