import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { POST, GET } from './route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
  generateDocNumber: vi.fn(async () => 'FA-202610-0001'),
  runTransaction: vi.fn(),
  companyDoc: vi.fn(),
  docStore: new Map<string, any>(),
  currentStrictTx: null as any,
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
  checkViewPermission: mocks.checkViewPermission,
}));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));

vi.mock('@/lib/firebaseAdmin', () => {
  const getDb = () => ({
    runTransaction: (cb: any) => cb(mocks.currentStrictTx),
    collection: (col: string) => ({
      doc: (id: string) => {
        if (col === 'Companies') {
          return {
            collection: (subCol: string) => ({
              doc: (subId: string) => ({
                id: subId,
                get: async () => ({
                  exists: mocks.docStore.has(`${subCol}/${subId}`),
                  data: () => mocks.docStore.get(`${subCol}/${subId}`),
                }),
              }),
              orderBy: () => ({
                limit: () => ({
                  get: async () => ({
                    docs: Array.from(mocks.docStore.entries())
                      .filter(([k]) => k.startsWith('FixedAssets/'))
                      .map(([k, v]) => ({ id: k.replace('FixedAssets/', ''), data: () => v })),
                  }),
                }),
              }),
            }),
            get: async () => ({ exists: true, data: () => ({ branch_isolation: false }) }),
          };
        }
        return { get: async () => ({ exists: false }) };
      },
    }),
  });
  return {
    adminDb: new Proxy({}, {
      get: (_target, prop) => (getDb() as any)[prop],
    }),
    getAdminDb: getDb,
  };
});

const validBody = {
  name: '신규 프레스 설비',
  category: '기계장치',
  acquired_at: '2026-02-10',
  cost: 10000000,
  residual_value: 1000000,
  useful_life_years: 10,
  method: 'STRAIGHT_LINE',
  opening_accumulated: 0,
};

function makeRequest(body: any, headers: Record<string, string> = {}) {
  const req = new NextRequest('http://localhost:3000/api/finance/fixed-assets', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...headers },
  });
  return req;
}

describe('POST & GET /api/finance/fixed-assets', () => {
  beforeEach(() => {
    mocks.docStore.clear();
    mocks.currentStrictTx = createStrictTx({
      get: async (ref: any) => {
        const path = ref.id ? `FixedAssets/${ref.id}` : 'dummy';
        return { exists: mocks.docStore.has(path), data: () => mocks.docStore.get(path) };
      },
      set: (ref: any, data: any) => mocks.docStore.set(`FixedAssets/${ref.id}`, data),
    });
    mocks.verifyUser.mockResolvedValue({ uid: 'u1', userData: { company_code: 'COMP_A', role: 'user' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  it('권한: 인증 없음 401, 쓰기권한 없음 403, master는 201', async () => {
    mocks.verifyUser.mockResolvedValueOnce({ error: 'Unauthorized', status: 401 });
    const res1 = await POST(makeRequest(validBody, { 'idempotency-key': 'valid-key-1234' }));
    expect(res1.status).toBe(401);
    expect(mocks.currentStrictTx.getWrites()).toHaveLength(0);

    mocks.checkWritePermission.mockResolvedValueOnce(false);
    const res2 = await POST(makeRequest(validBody, { 'idempotency-key': 'valid-key-1234' }));
    expect(res2.status).toBe(403);
    expect(mocks.currentStrictTx.getWrites()).toHaveLength(0);

    mocks.verifyUser.mockResolvedValueOnce({ uid: 'u_admin', userData: { company_code: 'COMP_A', role: 'master' } });
    const res3 = await POST(makeRequest(validBody, { 'idempotency-key': 'valid-key-master' }));
    expect(res3.status).toBe(201);
    expect(mocks.currentStrictTx.getWrites()).toHaveLength(1);
  });

  it('멱등키 검증: 없음, 7자, 65자, 특수문자 -> 400 & writes=0', async () => {
    const invalidKeys = ['', '1234567', 'a'.repeat(65), 'key with spaces', 'key@special!'];
    for (const key of invalidKeys) {
      const headers: Record<string, string> = key ? { 'idempotency-key': key } : {};
      const res = await POST(makeRequest(validBody, headers));
      expect(res.status).toBe(400);
      expect(mocks.currentStrictTx.getWrites()).toHaveLength(0);
    }
  });

  it('본문 유효성: 배열, 문자열, cost 문자열/소수/Infinity -> 400 & writes=0', async () => {
    const invalidBodies = [
      '[1, 2, 3]',
      '"just string"',
      { ...validBody, cost: '1000' },
      { ...validBody, cost: 1000.5 },
      { ...validBody, cost: Infinity },
    ];
    for (const b of invalidBodies) {
      const res = await POST(makeRequest(b, { 'idempotency-key': 'valid-key-1234' }));
      expect(res.status).toBe(400);
      expect(mocks.currentStrictTx.getWrites()).toHaveLength(0);
    }
  });

  it('멱등성: 동일 키 동일 본문은 200(쓰기 0회), 다른 본문은 409', async () => {
    const res1 = await POST(makeRequest(validBody, { 'idempotency-key': 'idemp-key-001' }));
    expect(res1.status).toBe(201);
    expect(mocks.currentStrictTx.getWrites()).toHaveLength(1);

    const tx2 = createStrictTx({
      get: async (ref: any) => ({
        exists: mocks.docStore.has(`FixedAssets/${ref.id}`),
        data: () => mocks.docStore.get(`FixedAssets/${ref.id}`),
      }),
      set: (ref: any, data: any) => mocks.docStore.set(`FixedAssets/${ref.id}`, data),
    });
    mocks.currentStrictTx = tx2;

    const res2 = await POST(makeRequest(validBody, { 'idempotency-key': 'idemp-key-001' }));
    expect(res2.status).toBe(200);
    expect(tx2.getWrites()).toHaveLength(0);

    const res3 = await POST(makeRequest({ ...validBody, cost: 20000000 }, { 'idempotency-key': 'idemp-key-001' }));
    expect(res3.status).toBe(409);
    expect(tx2.getWrites()).toHaveLength(0);
  });

  it('GET /api/finance/fixed-assets: 권한 및 목록 조회', async () => {
    mocks.checkViewPermission.mockResolvedValueOnce(false);
    const req1 = new NextRequest('http://localhost:3000/api/finance/fixed-assets');
    const res1 = await GET(req1);
    expect(res1.status).toBe(403);

    mocks.checkViewPermission.mockResolvedValueOnce(true);
    mocks.docStore.set('FixedAssets/FA_1', { name: 'A1', is_deleted: false });
    const req2 = new NextRequest('http://localhost:3000/api/finance/fixed-assets');
    const res2 = await GET(req2);
    expect(res2.status).toBe(200);
    const json = await res2.json();
    expect(json.success).toBe(true);
    expect(json.items).toHaveLength(1);
  });
});
