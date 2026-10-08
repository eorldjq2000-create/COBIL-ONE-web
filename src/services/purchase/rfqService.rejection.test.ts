import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { createRfq, cancelRfq, RfqError } from './rfqService';

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(async () => 'RFQ-202610-0001'),
}));

describe('rfqService — rejection cases (writes=0)', () => {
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

  it('존재하지 않는 PR 및 이미 RFQ 있는 PR 거절 (writes=0)', async () => {
    await expect(
      createRfq({
        db: mockDb,
        company_code: 'COMP_A',
        idempotencyKey: 'idemp-no-pr',
        payload: { pr_id: 'NO_PR', due_date: '2026-12-31', vendors: [{ vendor_id: 'V_01' }, { vendor_id: 'V_02' }] },
        user: {},
        uid: 'user_01',
        tx: strictTx,
      })
    ).rejects.toThrow(RfqError);
    expect(strictTx.getWrites().length).toBe(0);

    docStore.get('Companies/COMP_A/PurchaseRequests/PR_01').rfq_id = 'RFQ_OLD';
    await expect(
      createRfq({
        db: mockDb,
        company_code: 'COMP_A',
        idempotencyKey: 'idemp-has-rfq',
        payload: { pr_id: 'PR_01', due_date: '2026-12-31', vendors: [{ vendor_id: 'V_01' }, { vendor_id: 'V_02' }] },
        user: {},
        uid: 'user_01',
        tx: strictTx,
      })
    ).rejects.toThrow('이미 RFQ가 생성된 구매요청서입니다.');
    expect(strictTx.getWrites().length).toBe(0);
  });

  it('결재 미승인 또는 타 PR 결재문서 거절 (writes=0)', async () => {
    docStore.get('Companies/COMP_A/Approvals/APP_01').status = 'PENDING';
    await expect(
      createRfq({
        db: mockDb,
        company_code: 'COMP_A',
        idempotencyKey: 'idemp-pending',
        payload: { pr_id: 'PR_01', due_date: '2026-12-31', vendors: [{ vendor_id: 'V_01' }, { vendor_id: 'V_02' }] },
        user: {},
        uid: 'user_01',
        tx: strictTx,
      })
    ).rejects.toThrow('승인된 구매요청서만 RFQ를 열 수 있습니다.');
    expect(strictTx.getWrites().length).toBe(0);

    docStore.get('Companies/COMP_A/Approvals/APP_01').status = 'APPROVED';
    docStore.get('Companies/COMP_A/Approvals/APP_01').idempotency_key = 'pr-OTHER-1';
    await expect(
      createRfq({
        db: mockDb,
        company_code: 'COMP_A',
        idempotencyKey: 'idemp-wrong-app',
        payload: { pr_id: 'PR_01', due_date: '2026-12-31', vendors: [{ vendor_id: 'V_01' }, { vendor_id: 'V_02' }] },
        user: {},
        uid: 'user_01',
        tx: strictTx,
      })
    ).rejects.toThrow('승인된 구매요청서만 RFQ를 열 수 있습니다.');
    expect(strictTx.getWrites().length).toBe(0);
  });

  it('거래처 삭제, 타사 거래처, 빈 거래처 ID 거절 (writes=0)', async () => {
    docStore.get('Companies/COMP_A/Clients/V_01').is_deleted = true;
    await expect(
      createRfq({
        db: mockDb,
        company_code: 'COMP_A',
        idempotencyKey: 'idemp-del-v',
        payload: { pr_id: 'PR_01', due_date: '2026-12-31', vendors: [{ vendor_id: 'V_01' }, { vendor_id: 'V_02' }] },
        user: {},
        uid: 'user_01',
        tx: strictTx,
      })
    ).rejects.toThrow('거래처를 찾을 수 없습니다: V_01');
    expect(strictTx.getWrites().length).toBe(0);

    docStore.get('Companies/COMP_A/Clients/V_01').is_deleted = false;
    docStore.get('Companies/COMP_A/Clients/V_01').company_code = 'OTHER_COMPANY';
    await expect(
      createRfq({
        db: mockDb,
        company_code: 'COMP_A',
        idempotencyKey: 'idemp-other-co',
        payload: { pr_id: 'PR_01', due_date: '2026-12-31', vendors: [{ vendor_id: 'V_01' }, { vendor_id: 'V_02' }] },
        user: {},
        uid: 'user_01',
        tx: strictTx,
      })
    ).rejects.toThrow('거래처를 찾을 수 없습니다: V_01');
    expect(strictTx.getWrites().length).toBe(0);

    await expect(
      createRfq({
        db: mockDb,
        company_code: 'COMP_A',
        idempotencyKey: 'idemp-empty-v',
        payload: { pr_id: 'PR_01', due_date: '2026-12-31', vendors: [{ vendor_id: '   ' }, { vendor_id: 'V_02' }] },
        user: {},
        uid: 'user_01',
        tx: strictTx,
      })
    ).rejects.toThrow('거래처 ID가 비어있습니다.');
    expect(strictTx.getWrites().length).toBe(0);
  });

  it('cancelRfq: AWARDED 및 non-OPEN 취소 거절', async () => {
    docStore.set('Companies/COMP_A/RFQs/RFQ_AWARDED', { id: 'RFQ_AWARDED', status: 'AWARDED', pr_id: 'PR_01' });
    await expect(
      cancelRfq({ db: mockDb, company_code: 'COMP_A', rfq_id: 'RFQ_AWARDED', uid: 'user_01', tx: strictTx })
    ).rejects.toThrow('낙찰 진행 중이거나 이미 낙찰된 RFQ는 취소할 수 없습니다.');
    expect(strictTx.getWrites().length).toBe(0);
  });
});
