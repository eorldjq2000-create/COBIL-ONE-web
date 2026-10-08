import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { GET, DELETE } from './route';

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
      get: async () => ({
        docs: Array.from(mocks.docStore.entries())
          .filter(([k]) => k.startsWith(`${path}/${sub}/`))
          .map(([k, v]) => ({ id: k.replace(`${path}/${sub}/`, ''), data: () => v })),
      }),
    }),
  });

  const getDb = () => ({
    runTransaction: async (cb: any) => cb(mocks.currentStrictTx),
    collection: (col: string) => ({
      doc: (id: string) => ({
        collection: (sub: string) => ({
          doc: (subId: string) => getDocRef(`${col}/${id}/${sub}/${subId}`),
        }),
        get: async () => ({ exists: true, data: () => ({ branch_isolation: false }) }),
      }),
    }),
  });
  return { getAdminDb: getDb };
});

function makeReq(url: string, method: string) {
  return new NextRequest(url, { method });
}

describe('GET & DELETE /api/trade/rfqs/[id]', () => {
  beforeEach(() => {
    mocks.docStore.clear();
    mocks.currentStrictTx = createStrictTx({
      get: async (ref: any) => ({ exists: mocks.docStore.has(ref.path), data: () => mocks.docStore.get(ref.path) }),
      update: (ref: any, data: any) => {
        const cur = mocks.docStore.get(ref.path) || {};
        mocks.docStore.set(ref.path, { ...cur, ...data });
      },
    });
    mocks.verifyUser.mockResolvedValue({ uid: 'u1', userData: { company_code: 'COMP_A', role: 'user' } });
    mocks.checkWritePermission.mockResolvedValue(true);

    mocks.docStore.set('Companies/COMP_A/RFQs/RFQ_01', {
      id: 'RFQ_01',
      status: 'OPEN',
      pr_id: 'PR_01',
      items: [{ item_id: 'ITEM_1', quantity: 2 }],
      vendors: [{ vendor_id: 'V_1' }],
    });
    mocks.docStore.set('Companies/COMP_A/PurchaseRequests/PR_01', {
      id: 'PR_01',
      status: 'RFQ_OPEN',
      rfq_id: 'RFQ_01',
    });
  });

  it('GET /[id]: 정상 조회 (200) 및 comparison 반환', async () => {
    const res = await GET(makeReq('http://localhost/api/trade/rfqs/RFQ_01', 'GET'), {
      params: Promise.resolve({ id: 'RFQ_01' }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.rfq).toBeDefined();
    expect(data.comparison).toBeDefined();
    expect(data.result).toBeDefined();
  });

  it('GET /[id]: 존재하지 않는 RFQ 404', async () => {
    const res = await GET(makeReq('http://localhost/api/trade/rfqs/NO_RFQ', 'GET'), {
      params: Promise.resolve({ id: 'NO_RFQ' }),
    });
    expect(res.status).toBe(404);
  });

  it('DELETE /[id]: OPEN RFQ 취소 (200), PR 원복 및 rfq_id: null', async () => {
    const res = await DELETE(makeReq('http://localhost/api/trade/rfqs/RFQ_01', 'DELETE'), {
      params: Promise.resolve({ id: 'RFQ_01' }),
    });
    expect(res.status).toBe(200);
    const rfq = mocks.docStore.get('Companies/COMP_A/RFQs/RFQ_01');
    expect(rfq.status).toBe('CANCELED');
    const pr = mocks.docStore.get('Companies/COMP_A/PurchaseRequests/PR_01');
    expect(pr.status).toBe('APPROVED');
    expect(pr.rfq_id).toBeNull();
  });

  it('DELETE /[id]: AWARDED RFQ 취소 시도 -> 409', async () => {
    mocks.docStore.get('Companies/COMP_A/RFQs/RFQ_01').status = 'AWARDED';
    const res = await DELETE(makeReq('http://localhost/api/trade/rfqs/RFQ_01', 'DELETE'), {
      params: Promise.resolve({ id: 'RFQ_01' }),
    });
    expect(res.status).toBe(409);
  });

  it('권한 검증: 401, 403', async () => {
    mocks.verifyUser.mockResolvedValueOnce({ error: 'Unauthorized', status: 401 });
    const r1 = await GET(makeReq('http://localhost/api/trade/rfqs/RFQ_01', 'GET'), {
      params: Promise.resolve({ id: 'RFQ_01' }),
    });
    expect(r1.status).toBe(401);

    mocks.checkWritePermission.mockResolvedValueOnce(false);
    const r2 = await DELETE(makeReq('http://localhost/api/trade/rfqs/RFQ_01', 'DELETE'), {
      params: Promise.resolve({ id: 'RFQ_01' }),
    });
    expect(r2.status).toBe(403);
  });
});
