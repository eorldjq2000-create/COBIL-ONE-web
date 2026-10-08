import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { PUT } from './route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  docStore: new Map<string, any>(),
  currentStrictTx: null as any,
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

vi.mock('@/lib/firebase-admin', () => {
  const getDocRef = (path: string) => ({
    path,
    id: path.split('/').pop()!,
    get: async () => ({ id: path.split('/').pop()!, exists: mocks.docStore.has(path), data: () => mocks.docStore.get(path) }),
    collection: (sub: string) => ({
      doc: (subId: string) => getDocRef(`${path}/${sub}/${subId}`),
    }),
  });

  const getDb = () => ({
    runTransaction: async (cb: any) => cb(mocks.currentStrictTx),
    collection: (col: string) => ({
      doc: (id: string) => ({
        collection: (sub: string) => ({
          doc: (subId: string) => getDocRef(`${col}/${id}/${sub}/${subId}`),
        }),
      }),
    }),
  });
  return { getAdminDb: getDb };
});

function makeReq(url: string, body?: any) {
  return new NextRequest(url, {
    method: 'PUT',
    body: body ? JSON.stringify(body) : undefined,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('PUT /api/trade/rfqs/[id]/quotes', () => {
  beforeEach(() => {
    mocks.docStore.clear();
    mocks.currentStrictTx = createStrictTx({
      get: async (ref: any) => ({ exists: mocks.docStore.has(ref.path), data: () => mocks.docStore.get(ref.path) }),
      set: (ref: any, data: any) => mocks.docStore.set(ref.path, data),
    });
    mocks.verifyUser.mockResolvedValue({ uid: 'u1', userData: { company_code: 'COMP_A', role: 'user' } });
    mocks.checkWritePermission.mockResolvedValue(true);

    mocks.docStore.set('Companies/COMP_A/RFQs/RFQ_01', {
      id: 'RFQ_01',
      status: 'OPEN',
      vendors: [{ vendor_id: 'V_1' }, { vendor_id: 'V_2' }],
      items: [
        { item_id: 'ITEM_1', quantity: 3 },
        { item_id: 'ITEM_2', quantity: 2 },
      ],
    });
  });

  it('정상 견적 등록: 200, total_amount 서버 계산 (writes=1)', async () => {
    const res = await PUT(
      makeReq('http://localhost/api/trade/rfqs/RFQ_01/quotes', {
        vendor_id: 'V_1',
        lines: [
          { item_id: 'ITEM_1', unit_price: 1000 },
          { item_id: 'ITEM_2', unit_price: 500 },
        ],
      }),
      { params: Promise.resolve({ id: 'RFQ_01' }) }
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    // 1000 * 3 + 500 * 2 = 3000 + 1000 = 4000
    expect(data.quote.total_amount).toBe(4000);
    expect(data.quote.revision).toBe(1);
    expect(mocks.currentStrictTx.getWrites().length).toBe(1);
  });

  it('입력 검증: unit_price 0, 소수점, 문자열 -> 400', async () => {
    const invalidLines = [
      [{ item_id: 'ITEM_1', unit_price: 0 }, { item_id: 'ITEM_2', unit_price: 500 }],
      [{ item_id: 'ITEM_1', unit_price: 10.5 }, { item_id: 'ITEM_2', unit_price: 500 }],
      [{ item_id: 'ITEM_1', unit_price: '1000' }, { item_id: 'ITEM_2', unit_price: 500 }],
    ];

    for (const lines of invalidLines) {
      const res = await PUT(
        makeReq('http://localhost/api/trade/rfqs/RFQ_01/quotes', {
          vendor_id: 'V_1',
          lines,
        }),
        { params: Promise.resolve({ id: 'RFQ_01' }) }
      );
      expect(res.status).toBe(400);
      expect(mocks.currentStrictTx.getWrites().length).toBe(0);
    }
  });

  it('RFQ 밖 거래처 거절: 400', async () => {
    const res = await PUT(
      makeReq('http://localhost/api/trade/rfqs/RFQ_01/quotes', {
        vendor_id: 'V_UNKNOWN',
        lines: [
          { item_id: 'ITEM_1', unit_price: 1000 },
          { item_id: 'ITEM_2', unit_price: 500 },
        ],
      }),
      { params: Promise.resolve({ id: 'RFQ_01' }) }
    );
    expect(res.status).toBe(400);
    expect(mocks.currentStrictTx.getWrites().length).toBe(0);
  });

  it('OPEN이 아닌 RFQ (CANCELED) 거절: 409', async () => {
    mocks.docStore.get('Companies/COMP_A/RFQs/RFQ_01').status = 'CANCELED';
    const res = await PUT(
      makeReq('http://localhost/api/trade/rfqs/RFQ_01/quotes', {
        vendor_id: 'V_1',
        lines: [
          { item_id: 'ITEM_1', unit_price: 1000 },
          { item_id: 'ITEM_2', unit_price: 500 },
        ],
      }),
      { params: Promise.resolve({ id: 'RFQ_01' }) }
    );
    expect(res.status).toBe(409);
    expect(mocks.currentStrictTx.getWrites().length).toBe(0);
  });

  it('권한 검증: 401, 403', async () => {
    mocks.verifyUser.mockResolvedValueOnce({ error: 'Unauthorized', status: 401 });
    const r1 = await PUT(makeReq('http://localhost/api/trade/rfqs/RFQ_01/quotes', {}), {
      params: Promise.resolve({ id: 'RFQ_01' }),
    });
    expect(r1.status).toBe(401);

    mocks.checkWritePermission.mockResolvedValueOnce(false);
    const r2 = await PUT(makeReq('http://localhost/api/trade/rfqs/RFQ_01/quotes', {}), {
      params: Promise.resolve({ id: 'RFQ_01' }),
    });
    expect(r2.status).toBe(403);
  });
});
