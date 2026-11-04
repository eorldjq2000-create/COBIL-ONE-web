import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  generateDocNumber: vi.fn(),
  assertMonthOpen: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));
vi.mock('@/lib/finance/monthLock', async () => {
  const actual = await vi.importActual<any>('@/lib/finance/monthLock');
  return { ...actual, assertMonthOpen: mocks.assertMonthOpen };
});

let mockStore: Record<string, any>;
const mockDb = {
  collection: (colPath: string) => ({
    doc: (docId = 'auto_doc_1') => {
      const p = `${colPath}/${docId}`;
      return {
        id: docId,
        path: p,
        get: async () => ({ id: docId, exists: p in mockStore, data: () => mockStore[p] }),
        set: async (d: any) => { mockStore[p] = { ...d }; },
        update: async (d: any) => {
          if (!(p in mockStore)) throw new Error(`Doc not found: ${p}`);
          mockStore[p] = { ...mockStore[p], ...d };
        },
        collection: (subCol: string) => mockDb.collection(`${p}/${subCol}`),
      };
    },
    orderBy: () => ({
      limit: () => ({
        get: async () => ({
          docs: Object.keys(mockStore).filter((k) => k.startsWith(`${colPath}/`))
            .map((k) => ({ id: k.split('/').pop()!, data: () => mockStore[k] })),
        }),
      }),
      get: async () => ({
        docs: Object.keys(mockStore).filter((k) => k.startsWith(`${colPath}/`))
          .map((k) => ({ id: k.split('/').pop()!, data: () => mockStore[k] })),
      }),
    }),
  }),
  runTransaction: async (fn: any) => {
    const tx = {
      get: async (ref: any) => ({ exists: ref.path in mockStore, data: () => mockStore[ref.path] }),
      update: (ref: any, data: any) => { mockStore[ref.path] = { ...mockStore[ref.path], ...data }; },
      set: (ref: any, data: any) => { mockStore[ref.path] = { ...data }; },
    };
    return fn(tx);
  },
};

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { GET, POST } from './route';
import { GET as GET_ONE, PATCH } from './[id]/route';

const authedUser = {
  status: 200,
  uid: 'USR_01',
  userData: { company_code: 'COMP_A', role: 'sales_rep', user_name: '영업사원', uid: 'USR_01' },
};

describe('Sales Samples API Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    mocks.verifyUser.mockResolvedValue(authedUser);
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.generateDocNumber.mockResolvedValue('SP-001');
    mocks.assertMonthOpen.mockResolvedValue(undefined);
  });

  it('GET: 미인증 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await GET(new NextRequest('http://localhost/api/sales/samples'));
    expect(res.status).toBe(401);
  });

  it('GET: 모듈 권한 없으면 403 반환', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: 'Forbidden' });
    const res = await GET(new NextRequest('http://localhost/api/sales/samples'));
    expect(res.status).toBe(403);
  });

  it('GET: 목록 정상 조회', async () => {
    mockStore['Companies/COMP_A/SampleRequests/s1'] = { id: 's1', sample_no: 'SP-001', status: 'REQUESTED' };
    const res = await GET(new NextRequest('http://localhost/api/sales/samples'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.samples).toHaveLength(1);
  });

  it('POST: 유효성 검증 실패 시 400 반환', async () => {
    const res = await POST(
      new NextRequest('http://localhost/api/sales/samples', {
        method: 'POST',
        body: JSON.stringify({ client_id: '' }),
      })
    );
    expect(res.status).toBe(400);
  });

  it('POST: 정상 샘플 요청 등록 시 201 반환', async () => {
    const res = await POST(
      new NextRequest('http://localhost/api/sales/samples', {
        method: 'POST',
        body: JSON.stringify({
          client_id: 'C_1',
          client_name: '한빛상사',
          items: [{ item_id: 'IT_1', item_name: '신제품B', qty: 3, unit_cost: 5000 }],
        }),
      })
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.sample.status).toBe('REQUESTED');
  });

  it('GET [id]: 단건 조회 및 404 처리', async () => {
    mockStore['Companies/COMP_A/SampleRequests/s1'] = { id: 's1', sample_no: 'SP-001', status: 'REQUESTED' };
    const res = await GET_ONE(new NextRequest('http://localhost/api/sales/samples/s1'), { params: { id: 's1' } });
    expect(res.status).toBe(200);

    const res404 = await GET_ONE(new NextRequest('http://localhost/api/sales/samples/s99'), { params: { id: 's99' } });
    expect(res404.status).toBe(404);
  });

  it('PATCH [id]: 출고 전이 및 200 반환', async () => {
    mockStore['Companies/COMP_A/SampleRequests/s1'] = {
      id: 's1', sample_no: 'SP-001', status: 'REQUESTED',
      items: [{ item_id: 'IT_1', item_name: '신제품B', qty: 2 }], history: [],
    };
    mockStore['Companies/COMP_A/Lists/default/Items/IT_1'] = { qty: 10, item_name: '신제품B' };

    const res = await PATCH(
      new NextRequest('http://localhost/api/sales/samples/s1', {
        method: 'PATCH',
        body: JSON.stringify({ to_status: 'SHIPPED', shipment_date: '2026-11-02' }),
      }),
      { params: { id: 's1' } }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.sample.status).toBe('SHIPPED');
  });
});
