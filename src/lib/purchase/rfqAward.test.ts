import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { awardRfq } from './rfqAward';
import { PurchaseService } from '@/services/purchase.service';
import { submitQuote, RfqError } from '@/services/purchase/rfqService';

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(async () => 'RFQ-202610-0001'),
}));

describe('awardRfq — Core Logic & Edge Cases', () => {
  let docStore: Map<string, any>;
  let lastTx: any;
  let mockDb: any;
  let createOrderSpy: any;

  let txQueue: Promise<any>;

  const createMockDb = () => {
    const getDocRef = (path: string) => ({
      path,
      id: path.split('/').pop()!,
      get: async () => ({ exists: docStore.has(path), data: () => docStore.get(path) }),
      update: async (data: any) => {
        const cur = docStore.get(path) || {};
        docStore.set(path, { ...cur, ...data });
      },
      collection: (sub: string) => ({ doc: (subId: string) => getDocRef(`${path}/${sub}/${subId}`) }),
    });

    return {
      collection: (col: string) => ({
        doc: (id: string) => ({
          collection: (sub: string) => ({ doc: (subId: string) => getDocRef(`${col}/${id}/${sub}/${subId}`) }),
        }),
      }),
      runTransaction: async (cb: any) => {
        const run = async () => {
          lastTx = createStrictTx({
            get: async (ref: any) => ({ exists: docStore.has(ref.path), data: () => docStore.get(ref.path) }),
            set: (ref: any, data: any) => docStore.set(ref.path, data),
            update: (ref: any, data: any) => {
              const cur = docStore.get(ref.path) || {};
              docStore.set(ref.path, { ...cur, ...data });
            },
          });
          return cb(lastTx);
        };
        const res = txQueue.then(run);
        txQueue = res.catch(() => {});
        return res;
      },
    };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    docStore = new Map();
    lastTx = null;
    txQueue = Promise.resolve();
    mockDb = createMockDb();
    createOrderSpy = vi.spyOn(PurchaseService, 'createOrder').mockResolvedValue('PO_NEW_01');

    docStore.set('Companies/COMP_A/RFQs/RFQ_01', {
      id: 'RFQ_01', status: 'OPEN', pr_id: 'PR_01', branch_uid: 'BRANCH_SEOUL',
      vendors: [{ vendor_id: 'V_01', vendor_name: '최저가업체' }, { vendor_id: 'V_02', vendor_name: '고가업체' }],
      items: [{ item_id: 'ITEM_01', item_name: '규격원자재', spec: '10T', quantity: 20 }],
    });
    docStore.set('Companies/COMP_A/PurchaseRequests/PR_01', { id: 'PR_01', status: 'RFQ_OPEN' });
    docStore.set('Companies/COMP_A/Clients/V_01', { client_name: '최저가업체', is_deleted: false });
    docStore.set('Companies/COMP_A/Clients/V_02', { client_name: '고가업체', is_deleted: false });
    docStore.set('Companies/COMP_A/RFQs/RFQ_01/Quotes/V_01', { vendor_id: 'V_01', lines: [{ item_id: 'ITEM_01', unit_price: 1000 }], total_amount: 20000 });
    docStore.set('Companies/COMP_A/RFQs/RFQ_01/Quotes/V_02', { vendor_id: 'V_02', lines: [{ item_id: 'ITEM_01', unit_price: 1500 }], total_amount: 30000 });
  });

  it('성공: 최저가 벤더 낙찰 시 createOrder 인자 및 RFQ/PR 완료 단언', async () => {
    const res = await awardRfq({
      db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_01', expectedDate: '2026-11-20', uid: 'u_buyer', userData: { branch_id: '지점_강남' },
    });
    expect(res).toEqual({ success: true, status: 200, body: { success: true, poId: 'PO_NEW_01' } });
    expect(createOrderSpy).toHaveBeenCalledWith(
      'COMP_A',
      expect.objectContaining({
        vendor_id: 'V_01', vendor_name: '최저가업체', branch_id: '지점_강남', expected_date: '2026-11-20',
        items: [{ item_id: 'ITEM_01', item_name: '규격원자재', spec: '10T', quantity: 20, price: 1000, total_price: 20000 }],
      }),
      'u_buyer',
      { branchSource: { branch_uid: 'BRANCH_SEOUL' } }
    );
    expect(docStore.get('Companies/COMP_A/RFQs/RFQ_01').status).toBe('AWARDED');
    expect(docStore.get('Companies/COMP_A/RFQs/RFQ_01').po_id).toBe('PO_NEW_01');
    expect(docStore.get('Companies/COMP_A/PurchaseRequests/PR_01').status).toBe('AWARDED');
  });

  it('성공: 최저가 아닌 벤더 5자 이상 사유로 낙찰 성공', async () => {
    const res = await awardRfq({
      db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_02', expectedDate: '2026-11-20', reason: '납기단축을 위한 긴급발주', uid: 'u_buyer',
    });
    expect(res.status).toBe(200);
    expect(docStore.get('Companies/COMP_A/RFQs/RFQ_01').award_reason).toBe('납기단축을 위한 긴급발주');
  });

  it('거절: 최저가 아님 + 사유 없음/4자/공백 5자 거절 (writes=0, createOrder 0회)', async () => {
    const r1 = await awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_02', expectedDate: '2026-11-20', uid: 'u_buyer' });
    const r2 = await awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_02', expectedDate: '2026-11-20', reason: '사유네글', uid: 'u_buyer' });
    const r3 = await awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_02', expectedDate: '2026-11-20', reason: '     ', uid: 'u_buyer' });
    expect([r1.status, r2.status, r3.status]).toEqual([400, 400, 400]);
    expect(lastTx.getWrites().length).toBe(0);
    expect(createOrderSpy).not.toHaveBeenCalled();
  });

  it('거절: RFQ 밖 벤더·견적 없는 벤더·견적 미완료 벤더 (writes=0, createOrder 0회)', async () => {
    const rOut = await awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_OUT', expectedDate: '2026-11-20', uid: 'u_buyer' });
    docStore.delete('Companies/COMP_A/RFQs/RFQ_01/Quotes/V_01');
    const rNoQ = await awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_01', expectedDate: '2026-11-20', uid: 'u_buyer' });
    docStore.set('Companies/COMP_A/RFQs/RFQ_01/Quotes/V_01', { vendor_id: 'V_01', lines: [] });
    const rInc = await awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_01', expectedDate: '2026-11-20', uid: 'u_buyer' });
    expect([rOut.status, rNoQ.status, rInc.status]).toEqual([400, 400, 400]);
    expect(lastTx.getWrites().length).toBe(0);
    expect(createOrderSpy).not.toHaveBeenCalled();
  });

  it('거절: CANCELED RFQ 거절 (writes=0, createOrder 0회)', async () => {
    docStore.get('Companies/COMP_A/RFQs/RFQ_01').status = 'CANCELED';
    const res = await awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_01', expectedDate: '2026-11-20', uid: 'u_buyer' });
    expect(res.status).toBe(409);
    expect(lastTx.getWrites().length).toBe(0);
    expect(createOrderSpy).not.toHaveBeenCalled();
  });

  it('재전송: 이미 AWARDED 상태인 경우 idempotent 반환 (createOrder 0회)', async () => {
    docStore.get('Companies/COMP_A/RFQs/RFQ_01').status = 'AWARDED';
    docStore.get('Companies/COMP_A/RFQs/RFQ_01').po_id = 'PO_EXIST_99';
    const res = await awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_01', expectedDate: '2026-11-20', uid: 'u_buyer' });
    expect(res).toEqual({ success: true, status: 200, body: { success: true, idempotent: true, poId: 'PO_EXIST_99' } });
    expect(createOrderSpy).not.toHaveBeenCalled();
  });

  it('선점 경합: 10분 미만 재요청 시 409 AWARD_IN_PROGRESS', async () => {
    docStore.get('Companies/COMP_A/RFQs/RFQ_01').status = 'AWARDING';
    docStore.get('Companies/COMP_A/RFQs/RFQ_01').converting_at = new Date();
    const res = await awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_01', expectedDate: '2026-11-20', uid: 'u_buyer' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'AWARD_IN_PROGRESS' });
    expect(lastTx.getWrites().length).toBe(0);
    expect(createOrderSpy).not.toHaveBeenCalled();
  });

  it('재선점 및 멱등 충돌: 10분 이상 경과 시 같은 award_key로 재선점 후 충돌 시 409 AWARD_UNCERTAIN (복구안함)', async () => {
    docStore.get('Companies/COMP_A/RFQs/RFQ_01').status = 'AWARDING';
    docStore.get('Companies/COMP_A/RFQs/RFQ_01').award_key = 'uuid-old-key';
    docStore.get('Companies/COMP_A/RFQs/RFQ_01').converting_at = new Date(Date.now() - 11 * 60 * 1000);
    createOrderSpy.mockRejectedValueOnce(new Error('Idempotency collision: Duplicate request detected'));
    const res = await awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_01', expectedDate: '2026-11-20', uid: 'u_buyer' });
    expect(res.status).toBe(409);
    expect((res.body as any).error).toBe('AWARD_UNCERTAIN');
    expect(docStore.get('Companies/COMP_A/RFQs/RFQ_01').status).toBe('AWARDING');
  });

  it('동시 낙찰: 2건 요청 시 1건만 선점 성공하고 createOrder 1회 호출', async () => {
    const p1 = awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_01', expectedDate: '2026-11-20', uid: 'u_buyer1' });
    const p2 = awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_01', expectedDate: '2026-11-20', uid: 'u_buyer2' });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    expect(createOrderSpy).toHaveBeenCalledTimes(1);
  });

  it('복구: createOrder 400·부실거래처 throw 시 RFQ OPEN으로 복구', async () => {
    createOrderSpy.mockRejectedValueOnce(new Error('[부실거래처 차단] 신용 위험'));
    const res = await awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_01', expectedDate: '2026-11-20', uid: 'u_buyer' });
    expect(res.status).toBe(400);
    expect(docStore.get('Companies/COMP_A/RFQs/RFQ_01').status).toBe('OPEN');
  });

  it('복구: createOrder 500 에러 throw 시 RFQ OPEN으로 복구', async () => {
    createOrderSpy.mockRejectedValueOnce(new Error('DB failure'));
    const res = await awardRfq({ db: mockDb, cc: 'COMP_A', rfqId: 'RFQ_01', vendorId: 'V_01', expectedDate: '2026-11-20', uid: 'u_buyer' });
    expect(res.status).toBe(500);
    expect(docStore.get('Companies/COMP_A/RFQs/RFQ_01').status).toBe('OPEN');
  });

  it('낙찰 중 견적 수정: RFQ가 AWARDING 상태일 때 submitQuote 거절 단언', async () => {
    docStore.get('Companies/COMP_A/RFQs/RFQ_01').status = 'AWARDING';
    await expect(
      submitQuote({
        db: mockDb, company_code: 'COMP_A', rfq_id: 'RFQ_01', payload: { vendor_id: 'V_01', lines: [{ item_id: 'ITEM_01', unit_price: 900 }] }, uid: 'u_vendor',
      })
    ).rejects.toThrow(RfqError);
  });
});
