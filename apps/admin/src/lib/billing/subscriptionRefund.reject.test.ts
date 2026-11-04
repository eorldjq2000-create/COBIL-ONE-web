import { describe, it, expect, vi, beforeEach } from 'vitest';
import { rejectSubscriptionRefund } from './subscriptionRefundReject';
import { adminDb } from '@/lib/firebase-admin';
import * as portone from '@/lib/portone';
import { createStrictTx } from '@/lib/testing/strictTx';

vi.mock('@/lib/firebase-admin', () => ({ adminDb: { collection: vi.fn(), runTransaction: vi.fn() } }));
vi.mock('@/lib/portone', () => ({ getPaymentInfoV2: vi.fn(), cancelPaymentV2: vi.fn() }));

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

describe('subscriptionRefundReject', () => {
  let docStore: Record<string, any>;
  let writeCount = 0;
  const adminSession = { email: 'admin@cobil.kr', uid: 'admin_1' };

  const resolvePath = (ref: any) =>
    ref?.path || (ref?.id ? (Object.keys(docStore).find((k) => k.endsWith(`/${ref.id}`)) || `mock/${ref.id}`) : 'mock/doc');

  beforeEach(() => {
    vi.clearAllMocks();
    docStore = {};
    writeCount = 0;

    (adminDb.collection as any).mockImplementation((colName: string) => ({
      doc: (docId: string) => {
        const fullPath = `${colName}/${docId}`;
        return {
          id: docId, path: fullPath,
          get: vi.fn(async () => ({ exists: fullPath in docStore, data: () => docStore[fullPath], id: docId, ref: { id: docId, path: fullPath } })),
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
          writeCount++;
          const path = resolvePath(ref);
          docStore[path] = { ...(docStore[path] || {}), ...updates };
        }),
        set: vi.fn((ref: any, data: any) => {
          writeCount++;
          assertNoDotKeyOrUndefined(data);
          const path = resolvePath(ref);
          docStore[path] = data;
        }),
      };
      return cb(createStrictTx(underlyingTx));
    });
  });

  it('1. Reason empty: 400 error, 0 writes, 0 PG calls', async () => {
    docStore['SubscriptionRefundRequests/req1'] = { id: 'req1', status: 'REQUESTED', payment_id: 'p1' };
    const res = await rejectSubscriptionRefund(adminSession, 'req1', '   ');
    expect(res.status).toBe(400);
    expect(res.error).toContain('INVALID_REQUEST');
    expect(writeCount).toBe(0);
    expect(portone.getPaymentInfoV2).toHaveBeenCalledTimes(0);
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(0);
  });

  it('2. Reason > 200 chars: 400 error, 0 writes, 0 PG calls', async () => {
    docStore['SubscriptionRefundRequests/req2'] = { id: 'req2', status: 'REQUESTED', payment_id: 'p2' };
    const longReason = 'a'.repeat(201);
    const res = await rejectSubscriptionRefund(adminSession, 'req2', longReason);
    expect(res.status).toBe(400);
    expect(res.error).toContain('INVALID_REQUEST');
    expect(writeCount).toBe(0);
    expect(portone.getPaymentInfoV2).toHaveBeenCalledTimes(0);
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(0);
  });

  it('3. Normal rejection (1-200 chars): 200 success, sets REJECTED, 0 PG calls', async () => {
    docStore['SubscriptionRefundRequests/req3'] = { id: 'req3', status: 'REQUESTED', payment_id: 'p3' };
    const res = await rejectSubscriptionRefund(adminSession, 'req3', '단순 변심 사유 부적합');
    expect(res.status).toBe(200);
    expect(res.success).toBe(true);
    expect(writeCount).toBe(1);
    expect(docStore['SubscriptionRefundRequests/req3'].status).toBe('REJECTED');
    expect(docStore['SubscriptionRefundRequests/req3'].reject_reason).toBe('단순 변심 사유 부적합');
    expect(portone.getPaymentInfoV2).toHaveBeenCalledTimes(0);
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(0);
  });

  it('4. Lease within 10 minutes: 409 error, 0 writes, 0 PG calls', async () => {
    const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
    docStore['SubscriptionRefundRequests/req4'] = {
      id: 'req4', status: 'PG_REQUESTED', payment_id: 'p4', pg_attempt_at: twoMinutesAgo,
    };
    const res = await rejectSubscriptionRefund(adminSession, 'req4', '승인 중 반려 시도');
    expect(res.status).toBe(409);
    expect(res.error).toContain('REFUND_IN_PROGRESS');
    expect(writeCount).toBe(0);
    expect(portone.getPaymentInfoV2).toHaveBeenCalledTimes(0);
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(0);
  });

  it('5. Lease > 10 min, already cancelled at PG: 409 error, 0 writes', async () => {
    const fifteenMinAgo = new Date(Date.now() - 15 * 60 * 1000);
    docStore['SubscriptionRefundRequests/req5'] = {
      id: 'req5', status: 'PG_REQUESTED', payment_id: 'p5', pg_attempt_at: fifteenMinAgo,
    };
    (portone.getPaymentInfoV2 as any).mockResolvedValue({
      cancellations: [{ id: 'c1', reason: 'SUB_REFUND:req5', status: 'SUCCEEDED' }],
    });

    const res = await rejectSubscriptionRefund(adminSession, 'req5', '이미 PG 취소 완료됨');
    expect(res.status).toBe(409);
    expect(res.error).toContain('ALREADY_CANCELLED_AT_PG');
    expect(writeCount).toBe(0);
    expect(portone.getPaymentInfoV2).toHaveBeenCalledTimes(1);
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(0);
  });

  it('6. Lease > 10 min, no PG cancellation: rejects successfully', async () => {
    const fifteenMinAgo = new Date(Date.now() - 15 * 60 * 1000);
    docStore['SubscriptionRefundRequests/req6'] = {
      id: 'req6', status: 'PG_REQUESTED', payment_id: 'p6', pg_attempt_at: fifteenMinAgo,
    };
    (portone.getPaymentInfoV2 as any).mockResolvedValue({ cancellations: [] });

    const res = await rejectSubscriptionRefund(adminSession, 'req6', '리스 만료 후 반려');
    expect(res.status).toBe(200);
    expect(res.success).toBe(true);
    expect(writeCount).toBe(1);
    expect(docStore['SubscriptionRefundRequests/req6'].status).toBe('REJECTED');
    expect(portone.getPaymentInfoV2).toHaveBeenCalledTimes(1);
    expect(portone.cancelPaymentV2).toHaveBeenCalledTimes(0);
  });
});
