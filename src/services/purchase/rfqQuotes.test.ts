import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { submitQuote, getRfqById, listRfqs } from './rfqService';

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(async () => 'RFQ-202610-0001'),
}));

describe('rfqService — quotes & query', () => {
  let docStore: Map<string, any>;
  let strictTx: any;
  let mockDb: any;

  beforeEach(() => {
    docStore = new Map();
    strictTx = createStrictTx({
      get: async (ref: any) => ({ exists: docStore.has(ref.path), data: () => docStore.get(ref.path) }),
      set: (ref: any, data: any) => docStore.set(ref.path, data),
    });

    const getDocRef = (path: string) => ({
      path,
      id: path.split('/').pop()!,
      get: async () => ({ id: path.split('/').pop()!, exists: docStore.has(path), data: () => docStore.get(path) }),
      collection: (sub: string) => ({
        doc: (subId: string) => getDocRef(`${path}/${sub}/${subId}`),
        get: async () => {
          const prefix = `${path}/${sub}/`;
          const docs = Array.from(docStore.entries())
            .filter(([k]) => k.startsWith(prefix))
            .map(([k, v]) => ({ id: k.replace(prefix, ''), data: () => v }));
          return { docs };
        },
      }),
    });

    mockDb = {
      collection: (col: string) => ({
        doc: (id: string) => ({
          collection: (sub: string) => ({
            doc: (subId: string) => getDocRef(`${col}/${id}/${sub}/${subId}`),
            orderBy: () => ({
              limit: () => ({
                get: async () => {
                  const prefix = `${col}/${id}/${sub}/`;
                  const docs = Array.from(docStore.entries())
                    .filter(([k]) => k.startsWith(prefix) && !k.includes('/Quotes/'))
                    .map(([k, v]) => ({ id: k.replace(prefix, ''), data: () => v }));
                  return { docs };
                },
              }),
            }),
          }),
          get: async () => ({ exists: true, data: () => ({ branch_isolation: false }) }),
        }),
      }),
      runTransaction: async (cb: any) => cb(strictTx),
    };

    docStore.set('Companies/COMP_A/RFQs/RFQ_01', {
      id: 'RFQ_01',
      status: 'OPEN',
      due_date: '2020-01-01',
      vendors: [{ vendor_id: 'V_01' }, { vendor_id: 'V_02' }],
      items: [{ item_id: 'ITEM_01', quantity: 2 }, { item_id: 'ITEM_02', quantity: 5 }],
      branch_uid: 'B_01',
      created_by: 'user_01',
    });
  });

  it('정상 견적 입력: total_amount 서버 계산 및 revision 1, 마감 지난 OPEN 허용', async () => {
    const res = await submitQuote({
      db: mockDb,
      company_code: 'COMP_A',
      rfq_id: 'RFQ_01',
      payload: {
        vendor_id: 'V_01',
        lines: [{ item_id: 'ITEM_01', unit_price: 1000 }, { item_id: 'ITEM_02', unit_price: 2000 }],
      },
      uid: 'user_01',
      tx: strictTx,
    });

    expect(res.revision).toBe(1);
    expect(res.total_amount).toBe(12000);
    expect(strictTx.getWrites().length).toBe(1);
  });

  it('견적 덮어쓰기: revision 증가 (1 -> 2)', async () => {
    docStore.set('Companies/COMP_A/RFQs/RFQ_01/Quotes/V_01', { vendor_id: 'V_01', revision: 1 });
    const res = await submitQuote({
      db: mockDb,
      company_code: 'COMP_A',
      rfq_id: 'RFQ_01',
      payload: {
        vendor_id: 'V_01',
        lines: [{ item_id: 'ITEM_01', unit_price: 1500 }, { item_id: 'ITEM_02', unit_price: 2500 }],
      },
      uid: 'user_01',
      tx: strictTx,
    });
    expect(res.revision).toBe(2);
    expect(res.total_amount).toBe(15500);
  });

  it('견적 거절 케이스: RFQ 밖 벤더, 품목 누락, CANCELED 상태 (writes=0)', async () => {
    await expect(
      submitQuote({
        db: mockDb,
        company_code: 'COMP_A',
        rfq_id: 'RFQ_01',
        payload: { vendor_id: 'V_UNKNOWN', lines: [{ item_id: 'ITEM_01', unit_price: 1000 }, { item_id: 'ITEM_02', unit_price: 2000 }] },
        uid: 'user_01',
        tx: strictTx,
      })
    ).rejects.toThrow('RFQ에 지정되지 않은 거래처입니다.');
    expect(strictTx.getWrites().length).toBe(0);

    await expect(
      submitQuote({
        db: mockDb,
        company_code: 'COMP_A',
        rfq_id: 'RFQ_01',
        payload: { vendor_id: 'V_01', lines: [{ item_id: 'ITEM_01', unit_price: 1000 }] },
        uid: 'user_01',
        tx: strictTx,
      })
    ).rejects.toThrow();
    expect(strictTx.getWrites().length).toBe(0);

    docStore.get('Companies/COMP_A/RFQs/RFQ_01').status = 'CANCELED';
    await expect(
      submitQuote({
        db: mockDb,
        company_code: 'COMP_A',
        rfq_id: 'RFQ_01',
        payload: { vendor_id: 'V_01', lines: [{ item_id: 'ITEM_01', unit_price: 1000 }, { item_id: 'ITEM_02', unit_price: 2000 }] },
        uid: 'user_01',
        tx: strictTx,
      })
    ).rejects.toThrow('OPEN 상태의 RFQ에만 견적을 입력할 수 있습니다.');
    expect(strictTx.getWrites().length).toBe(0);
  });

  it('getRfqById 및 listRfqs 조회', async () => {
    docStore.get('Companies/COMP_A/RFQs/RFQ_01').status = 'OPEN';
    docStore.set('Companies/COMP_A/RFQs/RFQ_01/Quotes/V_01', {
      vendor_id: 'V_01',
      lines: [{ item_id: 'ITEM_01', unit_price: 1000 }, { item_id: 'ITEM_02', unit_price: 2000 }],
      total_amount: 12000,
    });

    const byId = await getRfqById({
      db: mockDb,
      company_code: 'COMP_A',
      id: 'RFQ_01',
      user: { role: 'master' },
      uid: 'user_01',
    });
    expect(byId.rfq.id).toBe('RFQ_01');
    expect(byId.quotes.length).toBe(1);
    expect(byId.comparison).toBeDefined();

    const list = await listRfqs({
      db: mockDb,
      company_code: 'COMP_A',
      user: { role: 'master' },
      uid: 'user_01',
    });
    expect(list.length).toBe(1);
  });
});
