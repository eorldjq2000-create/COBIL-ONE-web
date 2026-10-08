import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { createRfq, cancelRfq } from './rfqService';

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(async () => 'RFQ-202610-0001'),
}));

describe('rfqService — createRfq & cancelRfq success flows', () => {
  let docStore: Map<string, any>;
  let strictTx: any;
  let mockDb: any;

  beforeEach(() => {
    docStore = new Map();
    strictTx = createStrictTx({
      get: async (ref: any) => ({ exists: docStore.has(ref.path), data: () => docStore.get(ref.path) }),
      set: (ref: any, data: any) => docStore.set(ref.path, data),
      update: (ref: any, data: any) => {
        const cur = docStore.get(ref.path) || {};
        docStore.set(ref.path, { ...cur, ...data });
      },
    });

    const getDocRef = (path: string) => ({
      path,
      id: path.split('/').pop()!,
      get: async () => ({ exists: docStore.has(path), data: () => docStore.get(path) }),
      collection: (sub: string) => ({ doc: (subId: string) => getDocRef(`${path}/${sub}/${subId}`) }),
    });

    mockDb = {
      collection: (col: string) => ({
        doc: (id: string) => ({
          collection: (sub: string) => ({ doc: (subId: string) => getDocRef(`${col}/${id}/${sub}/${subId}`) }),
        }),
      }),
      runTransaction: async (cb: any) => cb(strictTx),
    };

    docStore.set('Companies/COMP_A/PurchaseRequests/PR_01', {
      id: 'PR_01',
      title: '원자재 구매',
      status: 'PENDING_APPROVAL',
      submit_seq: 1,
      approval_id: 'APP_01',
      rfq_id: null,
      created_by: 'user_01',
      branch_uid: 'B_01',
      items: [{ item_id: 'ITEM_01', quantity: 10 }],
    });

    docStore.set('Companies/COMP_A/Approvals/APP_01', {
      id: 'APP_01',
      status: 'APPROVED',
      doc_type: '구매요청서',
      requester_uid: 'user_01',
      idempotency_key: 'pr-PR_01-1',
    });

    docStore.set('Companies/COMP_A/Clients/V_01', { client_name: '거래처1', company_code: 'COMP_A', is_deleted: false });
    docStore.set('Companies/COMP_A/Clients/V_02', { name: '거래처2', company_code: 'COMP_A', is_deleted: false });
  });

  it('정상 RFQ 생성: PR -> RFQ_OPEN + rfq_id, RFQ 문서 생성 (writes=2)', async () => {
    const res = await createRfq({
      db: mockDb,
      company_code: 'COMP_A',
      idempotencyKey: 'idemp-100',
      payload: { pr_id: 'PR_01', due_date: '2026-12-31', vendors: [{ vendor_id: 'V_01' }, { vendor_id: 'V_02' }] },
      user: { role: 'user', branch_uid: 'B_01' },
      uid: 'user_01',
      tx: strictTx,
    });
    expect(res.idempotent).toBe(false);
    expect(res.rfq.status).toBe('OPEN');
    expect(res.rfq.vendors).toEqual([
      { vendor_id: 'V_01', vendor_name: '거래처1' },
      { vendor_id: 'V_02', vendor_name: '거래처2' },
    ]);
    expect(strictTx.getWrites().length).toBe(2);
  });

  it('동일 멱등키 재생성: 기존 문서 반환 및 writes=0', async () => {
    await createRfq({
      db: mockDb,
      company_code: 'COMP_A',
      idempotencyKey: 'idemp-dup',
      payload: { pr_id: 'PR_01', due_date: '2026-12-31', vendors: [{ vendor_id: 'V_01' }, { vendor_id: 'V_02' }] },
      user: {},
      uid: 'user_01',
      tx: strictTx,
    });

    const tx2 = createStrictTx({
      get: async (ref: any) => ({ exists: docStore.has(ref.path), data: () => docStore.get(ref.path) }),
    });

    const res2 = await createRfq({
      db: mockDb,
      company_code: 'COMP_A',
      idempotencyKey: 'idemp-dup',
      payload: { pr_id: 'PR_01', due_date: '2026-12-31', vendors: [{ vendor_id: 'V_01' }, { vendor_id: 'V_02' }] },
      user: {},
      uid: 'user_01',
      tx: tx2,
    });
    expect(res2.idempotent).toBe(true);
    expect(tx2.getWrites().length).toBe(0);
  });

  it('cancelRfq 및 취소 후 재생성 성공', async () => {
    await createRfq({
      db: mockDb,
      company_code: 'COMP_A',
      idempotencyKey: 'idemp-to-cancel',
      payload: { pr_id: 'PR_01', due_date: '2026-12-31', vendors: [{ vendor_id: 'V_01' }, { vendor_id: 'V_02' }] },
      user: {},
      uid: 'user_01',
      tx: strictTx,
    });

    const txCancel = createStrictTx({
      get: async (ref: any) => ({ exists: docStore.has(ref.path), data: () => docStore.get(ref.path) }),
      update: (ref: any, data: any) => {
        const cur = docStore.get(ref.path) || {};
        docStore.set(ref.path, { ...cur, ...data });
      },
    });

    await cancelRfq({ db: mockDb, company_code: 'COMP_A', rfq_id: 'RFQ_idemp-to-cancel', uid: 'user_01', tx: txCancel });
    const pr = docStore.get('Companies/COMP_A/PurchaseRequests/PR_01');
    expect(pr.rfq_id).toBeNull();
    expect(pr.status).toBe('APPROVED');

    const txRecreate = createStrictTx({
      get: async (ref: any) => ({ exists: docStore.has(ref.path), data: () => docStore.get(ref.path) }),
      set: (ref: any, data: any) => docStore.set(ref.path, data),
      update: (ref: any, data: any) => {
        const cur = docStore.get(ref.path) || {};
        docStore.set(ref.path, { ...cur, ...data });
      },
    });

    const resRecreate = await createRfq({
      db: mockDb,
      company_code: 'COMP_A',
      idempotencyKey: 'idemp-new-after-cancel',
      payload: { pr_id: 'PR_01', due_date: '2026-12-31', vendors: [{ vendor_id: 'V_01' }, { vendor_id: 'V_02' }] },
      user: {},
      uid: 'user_01',
      tx: txRecreate,
    });
    expect(resRecreate.rfq.status).toBe('OPEN');
    expect(docStore.get('Companies/COMP_A/PurchaseRequests/PR_01').rfq_id).toBe('RFQ_idemp-new-after-cancel');
  });
});
