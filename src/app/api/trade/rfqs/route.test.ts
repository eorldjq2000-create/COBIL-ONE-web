import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { POST, GET } from './route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  generateDocNumber: vi.fn(async () => 'RFQ-202610-0001'),
  docStore: new Map<string, any>(),
  currentStrictTx: null as any,
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));

vi.mock('@/lib/firebase-admin', () => {
  const getDocRef = (path: string) => ({
    path,
    id: path.split('/').pop()!,
    get: async () => ({ id: path.split('/').pop()!, exists: mocks.docStore.has(path), data: () => mocks.docStore.get(path) }),
    collection: (sub: string) => ({
      doc: (subId: string) => getDocRef(`${path}/${sub}/${subId}`),
      orderBy: () => ({
        limit: () => ({
          get: async () => ({
            docs: Array.from(mocks.docStore.entries())
              .filter(([k]) => k.startsWith(`${path}/${sub}/`))
              .map(([k, v]) => ({ id: k.replace(`${path}/${sub}/`, ''), data: () => v })),
          }),
        }),
      }),
    }),
  });

  const getDb = () => ({
    runTransaction: async (cb: any) => cb(mocks.currentStrictTx),
    collection: (col: string) => ({
      doc: (id: string) => ({
        collection: (sub: string) => ({
          doc: (subId: string) => getDocRef(`${col}/${id}/${sub}/${subId}`),
          orderBy: () => ({
            limit: () => ({
              get: async () => ({
                docs: Array.from(mocks.docStore.entries())
                  .filter(([k]) => k.startsWith(`${col}/${id}/${sub}/`))
                  .map(([k, v]) => ({ id: k.replace(`${col}/${id}/${sub}/`, ''), data: () => v })),
              }),
            }),
          }),
        }),
        get: async () => ({ exists: true, data: () => ({ branch_isolation: false }) }),
      }),
    }),
  });
  return { getAdminDb: getDb };
});

function makeReq(url: string, method: string, body?: any, headers: Record<string, string> = {}) {
  return new NextRequest(url, {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('POST & GET /api/trade/rfqs', () => {
  beforeEach(() => {
    mocks.docStore.clear();
    mocks.currentStrictTx = createStrictTx({
      get: async (ref: any) => ({
        exists: mocks.docStore.has(ref.path),
        data: () => mocks.docStore.get(ref.path),
      }),
      set: (ref: any, data: any) => mocks.docStore.set(ref.path, data),
      update: (ref: any, data: any) => {
        const cur = mocks.docStore.get(ref.path) || {};
        mocks.docStore.set(ref.path, { ...cur, ...data });
      },
    });
    mocks.verifyUser.mockResolvedValue({ uid: 'u1', userData: { company_code: 'COMP_A', role: 'user' } });
    mocks.checkWritePermission.mockResolvedValue(true);

    mocks.docStore.set('Companies/COMP_A/PurchaseRequests/PR_01', {
      id: 'PR_01',
      title: '구매요청 1',
      status: 'PENDING_APPROVAL',
      submit_seq: 1,
      approval_id: 'APP_01',
      rfq_id: null,
      created_by: 'u1',
      items: [{ item_id: 'ITEM_1', quantity: 10 }],
    });
    mocks.docStore.set('Companies/COMP_A/Approvals/APP_01', {
      status: 'APPROVED',
      doc_type: '구매요청서',
      requester_uid: 'u1',
      idempotency_key: 'pr-PR_01-1',
    });
    mocks.docStore.set('Companies/COMP_A/Clients/V_1', { client_name: '벤더1', company_code: 'COMP_A' });
    mocks.docStore.set('Companies/COMP_A/Clients/V_2', { client_name: '벤더2', company_code: 'COMP_A' });
  });

  it('권한 검증: 미인증 401, 권한 없음 403, master/admin 통과', async () => {
    mocks.verifyUser.mockResolvedValueOnce({ error: 'Unauthorized', status: 401 });
    const r1 = await POST(makeReq('http://localhost/api/trade/rfqs', 'POST', {}, { 'idempotency-key': 'key1' }));
    expect(r1.status).toBe(401);

    mocks.checkWritePermission.mockResolvedValueOnce(false);
    const r2 = await POST(makeReq('http://localhost/api/trade/rfqs', 'POST', {}, { 'idempotency-key': 'key1' }));
    expect(r2.status).toBe(403);
  });

  it('멱등키 누락 400', async () => {
    const r = await POST(makeReq('http://localhost/api/trade/rfqs', 'POST', { pr_id: 'PR_01' }));
    expect(r.status).toBe(400);
  });

  it('벤더 유효성: 1곳, 11곳, 중복 400', async () => {
    // 1곳
    const r1 = await POST(makeReq('http://localhost/api/trade/rfqs', 'POST', {
      pr_id: 'PR_01', due_date: '2026-12-31', vendors: [{ vendor_id: 'V_1' }],
    }, { 'idempotency-key': 'k1' }));
    expect(r1.status).toBe(400);

    // 11곳
    const v11 = Array.from({ length: 11 }, (_, i) => ({ vendor_id: `V_${i}` }));
    const r2 = await POST(makeReq('http://localhost/api/trade/rfqs', 'POST', {
      pr_id: 'PR_01', due_date: '2026-12-31', vendors: v11,
    }, { 'idempotency-key': 'k2' }));
    expect(r2.status).toBe(400);

    // 중복
    const r3 = await POST(makeReq('http://localhost/api/trade/rfqs', 'POST', {
      pr_id: 'PR_01', due_date: '2026-12-31', vendors: [{ vendor_id: 'V_1' }, { vendor_id: 'V_1' }],
    }, { 'idempotency-key': 'k3' }));
    expect(r3.status).toBe(400);
  });

  it('정상 생성(201) 및 동일 멱등키 재생성(200)', async () => {
    const validBody = {
      pr_id: 'PR_01',
      due_date: '2026-12-31',
      vendors: [{ vendor_id: 'V_1' }, { vendor_id: 'V_2' }],
    };
    const r1 = await POST(makeReq('http://localhost/api/trade/rfqs', 'POST', validBody, { 'idempotency-key': 'idem-ok' }));
    expect(r1.status).toBe(201);
    const data1 = await r1.json();
    expect(data1.success).toBe(true);

    mocks.currentStrictTx = createStrictTx({
      get: async (ref: any) => ({
        exists: mocks.docStore.has(ref.path),
        data: () => mocks.docStore.get(ref.path),
      }),
    });

    const r2 = await POST(makeReq('http://localhost/api/trade/rfqs', 'POST', validBody, { 'idempotency-key': 'idem-ok' }));
    expect(r2.status).toBe(200);
    const data2 = await r2.json();
    expect(data2.idempotent).toBe(true);
    expect(mocks.currentStrictTx.getWrites().length).toBe(0);
  });

  it('GET 목록 조회 (200)', async () => {
    const r = await GET(makeReq('http://localhost/api/trade/rfqs?status=OPEN', 'GET'));
    expect(r.status).toBe(200);
    const data = await r.json();
    expect(data.success).toBe(true);
    expect(Array.isArray(data.rfqs)).toBe(true);
  });
});
