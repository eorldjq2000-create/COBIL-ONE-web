import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
}));

const mockDocGet = vi.fn();
const mockCollectionGet = vi.fn();
const mockWhere = vi.fn();
const mockLimit = vi.fn();
const mockOrderBy = vi.fn();

const createMockCollection = (data: any[] = []) => {
  const getFn = vi.fn(async () => ({
    docs: data.map((d, i) => ({ id: d.id || `doc_${i}`, data: () => d })),
  }));
  const chain: any = {
    get: getFn,
    where: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    doc: vi.fn(() => ({
      get: mockDocGet,
      collection: vi.fn(() => chain),
    })),
  };
  return chain;
};

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({
            get: mockDocGet,
            collection: vi.fn((subCol: string) => {
              if (subCol === 'Settings') {
                return { doc: vi.fn(() => ({ get: vi.fn(async () => ({ exists: true, data: () => ({ common_apis: { ml_demand_sensing: { enabled: true } } }) })) })) };
              }
              return createMockCollection();
            }),
          })),
        };
      }
      return createMockCollection();
    }),
  },
}));

describe('GET /api/admin/companies/[code]/overview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 인증 실패 시 401 반환', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_FAILED'));
    const req = new NextRequest('http://localhost:3000/api/admin/companies/COMP_01/overview');
    const res = await GET(req, { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(401);
  });

  it('2. 정상 응답 시 병렬 읽기 및 카드 데이터 반환', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce({ uid: 'adm_1', email: 'admin@cobil.com', role: 'admin' } as any);
    mockDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        company_name: '테스트기업',
        subscriptionStatus: 'ACTIVE',
        planType: 'PRO',
        maxStaff: 10,
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/admin/companies/COMP_01/overview');
    const res = await GET(req, { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.company_code).toBe('COMP_01');
    expect(body.subscription.data.company_name).toBe('테스트기업');
    expect(body.subscription.data.subscriptionStatus).toBe('ACTIVE');
  });

  it('3. 부분 실패 허용: 한 컬렉션 실패 시에도 다른 카드는 정상 반환', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce({ uid: 'adm_1', email: 'admin@cobil.com', role: 'admin' } as any);
    mockDocGet.mockRejectedValueOnce(new Error('DB_READ_ERROR'));

    const req = new NextRequest('http://localhost:3000/api/admin/companies/COMP_01/overview');
    const res = await GET(req, { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.subscription.error).toBe('LOAD_FAILED');
    expect(body.payments.data).toBeDefined();
  });
});
