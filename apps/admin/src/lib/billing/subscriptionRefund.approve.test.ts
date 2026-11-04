import { describe, it, expect, vi, beforeEach } from 'vitest';
import { approveSubscriptionRefund } from './subscriptionRefundApprove';
import { adminDb } from '@/lib/firebase-admin';
import * as portone from '@/lib/portone';
import { createStrictTx } from '@/lib/testing/strictTx';

vi.mock('@/lib/firebase-admin', () => ({ adminDb: { collection: vi.fn(), runTransaction: vi.fn() } }));
vi.mock('@/lib/portone', () => ({ getPaymentInfoV2: vi.fn(), cancelPaymentV2: vi.fn() }));
vi.mock('@/lib/auth/verifyAdmin', () => ({ logAuditEvent: vi.fn() }));

function assertNoDotKeyOrUndefined(obj: any, path: string = '') {
  if (obj === undefined) throw new Error(`Undefined at ${path}`);
  if (obj && typeof obj === 'object') {
    if (obj.constructor && obj.constructor.name !== 'Object' && obj.constructor.name !== 'Array') return;
    for (const [k, v] of Object.entries(obj)) {
      if (k.includes('.')) throw new Error(`Dot key '${k}' at ${path}`);
      assertNoDotKeyOrUndefined(v, path ? `${path}.${k}` : k);
    }
  }
}

describe('subscriptionRefundApprove', () => {
  let docStore: Record<string, any>;
  const adminSession = { email: 'admin@cobil.kr', uid: 'admin_1' };

  const resolvePath = (ref: any) =>
    ref?.path || (ref?.id ? (Object.keys(docStore).find((k) => k.endsWith(`/${ref.id}`)) || `mock/${ref.id}`) : 'mock/doc');

  beforeEach(() => {
    vi.clearAllMocks();
    docStore = {};

    (adminDb.collection as any).mockImplementation((colName: string) => ({
      doc: (docId: string) => {
        const fullPath = `${colName}/${docId}`;
        return {
          id: docId, path: fullPath,
          get: vi.fn(async () => ({ exists: fullPath in docStore, data: () => docStore[fullPath], ref: { id: docId, path: fullPath } })),
          collection: (subName: string) => ({
            doc: () => ({
              id: 'sub_doc_1', path: `${fullPath}/${subName}/sub_doc_1`,
              set: vi.fn((data: any) => { assertNoDotKeyOrUndefined(data); docStore[`${fullPath}/${subName}/sub_doc_1`] = data; }),
            }),
          }),
        };
      },
    }));

    (adminDb.runTransaction as any).mockImplementation(async (cb: (t: any) => Promise<any>) => {
      const underlyingTx = {
        get: vi.fn(async (ref: any) => {
          const path = resolvePath(ref);
          const data = docStore[path];
          return { exists: Boolean(data), data: () => data || {}, id: ref.id, ref: { id: ref.id, path } };
        }),
        update: vi.fn((ref: any, updates: any) => {
          const path = resolvePath(ref);
          docStore[path] = { ...(docStore[path] || {}), ...updates };
        }),
        set: vi.fn((ref: any, data: any) => {
          assertNoDotKeyOrUndefined(data);
          const path = resolvePath(ref);
          docStore[path] = data;
        }),
      };
      return cb(createStrictTx(underlyingTx));
    });
  });

  it('1. INITIAL approval: cancels PG, revokes modules, turns off auto_pay, restores credit', async () => {
    docStore['SubscriptionRefundRequests/req1'] = {
      id: 'req1', status: 'REQUESTED', company_code: 'comp1', payment_id: 'pay1',
      amount: 50000, credits_applied: 5000, charge_kind: 'INITIAL',
    };
    docStore['Companies/comp1'] = {
      master_uid: 'u1', subscriptionStatus: 'ACTIVE',
      activeModules: { core: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' } },
    };
    docStore['Users/u1'] = { activeModules: { core: { status: 'ACTIVE' } } };
    docStore['payments/pay1'] = {
      charge_kind: 'INITIAL', purchased_modules: ['core', 'sales'], credits_applied: 5000,
    };

    (portone.getPaymentInfoV2 as any).mockResolvedValue({ amount: { total: 50000, cancelled: 0 }, cancellableAmount: 50000, cancellations: [] });
    (portone.cancelPaymentV2 as any).mockResolvedValue({ cancellation: { id: 'c1', cancelledAt: '2026-10-06T12:00:00Z' } });

    const res = await approveSubscriptionRefund(adminSession, 'req1');
    expect(res.success).toBe(true);
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(1);
    expect(portone.cancelPaymentV2).toHaveBeenCalledWith('pay1', 'SUB_REFUND:req1', { amount: 50000, currentCancellableAmount: 50000 });

    const cData = docStore['Companies/comp1'];
    expect(cData['billing.auto_pay']).toBe(false);
    expect(cData['billing.status']).toBe('ENDED');
    expect(cData['activeModules.core.status']).toBe('REFUNDED');
    expect(cData['subscriptionStatus']).toBe('EXPIRED');

    const ledger = docStore['Companies/comp1/CoinTransactions/sub_doc_1'];
    expect(ledger).toBeDefined();
    expect(ledger.type).toBe('REFUND_PAID');
    expect(ledger.amount).toBe(5000);
    assertNoDotKeyOrUndefined(ledger);
  });

  it('2. MID_TERM approval: revokes added modules only, reverts seat changes', async () => {
    docStore['SubscriptionRefundRequests/req2'] = {
      id: 'req2', status: 'REQUESTED', company_code: 'comp1', payment_id: 'pay2',
      amount: 20000, charge_kind: 'MID_TERM',
    };
    docStore['Companies/comp1'] = {
      activeModules: { qms: { status: 'ACTIVE' }, core: { status: 'ACTIVE', paid_seats: 5 } },
    };
    docStore['payments/pay2'] = {
      charge_kind: 'MID_TERM', added_modules: ['qms'], seat_changes: { core: { from: 2, to: 5 } },
    };

    (portone.getPaymentInfoV2 as any).mockResolvedValue({ cancellableAmount: 20000 });
    (portone.cancelPaymentV2 as any).mockResolvedValue({ id: 'c2' });

    const res = await approveSubscriptionRefund(adminSession, 'req2');
    expect(res.success).toBe(true);
    expect(docStore['Companies/comp1']['activeModules.qms.status']).toBe('REFUNDED');
    expect(docStore['Companies/comp1']['activeModules.core.paid_seats']).toBe(2);
    expect(docStore['Companies/comp1']['subscriptionStatus']).toBeUndefined();
  });

  it('3. RENEWAL approval: reverts end date, sets EXPIRED if past', async () => {
    docStore['SubscriptionRefundRequests/req3'] = {
      id: 'req3', status: 'REQUESTED', company_code: 'comp1', payment_id: 'pay3',
      amount: 30000, charge_kind: 'RENEWAL',
    };
    docStore['Companies/comp1'] = { subscription_end_date: '2026-10-31T23:59:59.999Z' };
    docStore['payments/pay3'] = {
      charge_kind: 'RENEWAL', previous_end_date: '2026-09-30T23:59:59.999Z', new_end_date: '2026-10-31T23:59:59.999Z',
    };

    (portone.getPaymentInfoV2 as any).mockResolvedValue({ cancellableAmount: 30000 });
    (portone.cancelPaymentV2 as any).mockResolvedValue({ id: 'c3' });

    const res = await approveSubscriptionRefund(adminSession, 'req3');
    expect(res.success).toBe(true);
    expect(docStore['Companies/comp1']['subscription_end_date']).toBe('2026-09-30T23:59:59.999Z');
  });

  it('4. Already cancelled at PG: 0 cancelPaymentV2 calls, completes DB', async () => {
    docStore['SubscriptionRefundRequests/req4'] = {
      id: 'req4', status: 'REQUESTED', company_code: 'comp1', payment_id: 'pay4',
      amount: 10000, charge_kind: 'INITIAL',
    };
    docStore['Companies/comp1'] = { activeModules: { core: { status: 'ACTIVE' } } };
    docStore['payments/pay4'] = { charge_kind: 'INITIAL', purchased_modules: ['core'] };

    (portone.getPaymentInfoV2 as any).mockResolvedValue({
      cancellations: [{ id: 'prev_c4', reason: 'SUB_REFUND:req4', status: 'SUCCEEDED' }],
    });

    const res = await approveSubscriptionRefund(adminSession, 'req4');
    expect(res.success).toBe(true);
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(0);
    expect(docStore['SubscriptionRefundRequests/req4'].status).toBe('COMPLETED');
  });

  it('5. Cancellable < requested amount: returns 502, 0 cancel calls, 0 finish writes', async () => {
    docStore['SubscriptionRefundRequests/req5'] = {
      id: 'req5', status: 'REQUESTED', company_code: 'comp1', payment_id: 'pay5',
      amount: 10000, charge_kind: 'INITIAL',
    };
    docStore['Companies/comp1'] = { activeModules: { core: { status: 'ACTIVE' } } };

    (portone.getPaymentInfoV2 as any).mockResolvedValue({ cancellableAmount: 4000 });

    const res = await approveSubscriptionRefund(adminSession, 'req5');
    expect(res.status).toBe(502);
    expect(res.error).toContain('CANCELLABLE_MISMATCH');
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(0);
    expect(docStore['SubscriptionRefundRequests/req5'].status).toBe('PG_REQUESTED');
  });

  it('6. Credit-only payment: 0 PG calls, completes refund', async () => {
    docStore['SubscriptionRefundRequests/req6'] = {
      id: 'req6', status: 'REQUESTED', company_code: 'comp1', payment_id: 'pay6',
      amount: 0, credits_applied: 5000, charge_kind: 'INITIAL',
    };
    docStore['Companies/comp1'] = { activeModules: { core: { status: 'ACTIVE' } } };
    docStore['payments/pay6'] = { charge_kind: 'INITIAL', credits_applied: 5000 };

    const res = await approveSubscriptionRefund(adminSession, 'req6');
    expect(res.success).toBe(true);
    expect(portone.getPaymentInfoV2).toHaveBeenCalledTimes(0);
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(0);
    expect(docStore['SubscriptionRefundRequests/req6'].status).toBe('COMPLETED');
  });
});
