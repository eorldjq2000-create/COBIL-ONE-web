import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { verifyAdmin } from '@/lib/api-auth';
import { adminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/api-auth', () => ({
  verifyAdmin: vi.fn(),
}));

const {
  mockUsersCount,
  mockUsersCountGet,
  mockUsersWhere,
  mockPaymentsWhere,
  mockPaymentsGet,
  mockChartOrderBy,
  mockChartLimit,
  mockChartGet,
} = vi.hoisted(() => {
  const mockUsersCountGet = vi.fn();
  const mockUsersCount = vi.fn(() => ({ get: mockUsersCountGet }));
  const mockUsersWhere = vi.fn(() => ({ count: mockUsersCount }));

  const mockPaymentsGet = vi.fn();
  const mockPaymentsWhere2 = vi.fn(() => ({ get: mockPaymentsGet }));
  const mockPaymentsWhere = vi.fn((field: string, op: string, val: any) => {
    if (field === 'status') {
      return {
        orderBy: mockChartOrderBy,
      };
    }
    return {
      where: mockPaymentsWhere2,
    };
  });

  const mockChartGet = vi.fn();
  const mockChartLimit = vi.fn(() => ({ get: mockChartGet }));
  const mockChartOrderBy = vi.fn(() => ({ limit: mockChartLimit }));

  return {
    mockUsersCount,
    mockUsersCountGet,
    mockUsersWhere,
    mockPaymentsWhere,
    mockPaymentsGet,
    mockChartOrderBy,
    mockChartLimit,
    mockChartGet,
  };
});

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((col: string) => {
      if (col === 'Users') {
        return {
          count: mockUsersCount,
          where: mockUsersWhere,
        };
      }
      if (col === 'payments') {
        return {
          where: mockPaymentsWhere,
        };
      }
      return {};
    }),
  },
}));

describe('GET /api/admin/dashboard-stats', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      userData: { role: 'admin' },
      status: 200,
    });
  });

  const createReq = () => new NextRequest('http://localhost:3000/api/admin/dashboard-stats');

  it('1. 비관리자/정지 관리자 접근 시 거부(401/403) 및 DB 집계 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      error: 'ACCOUNT_BLOCKED',
      status: 403,
    });

    const res = await GET(createReq());
    expect(res.status).toBe(403);
    expect(mockUsersCount).not.toHaveBeenCalled();
    expect(mockPaymentsWhere).not.toHaveBeenCalled();
  });

  it('2. 정상 관리자 호출 시 대시보드 통계 및 차트 데이터 반환', async () => {
    mockUsersCountGet
      .mockResolvedValueOnce({ data: () => ({ count: 120 }) }) // totalUsers
      .mockResolvedValueOnce({ data: () => ({ count: 5 }) }); // todayUsers

    mockPaymentsGet.mockResolvedValue([
      { data: () => ({ amount: 50000 }) },
      { data: () => ({ amount: 30000 }) },
    ]);

    mockChartGet.mockResolvedValue([
      {
        data: () => ({
          amount: 50000,
          created_at: { toDate: () => new Date('2026-10-01T00:00:00Z') },
          card_number: '1234-5678-9012-3456', // 민감 필드가 문서에 있어도
          billing_key: 'secret_key',
        }),
      },
    ]);

    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.stats).toEqual({
      totalUsers: 120,
      todayUsers: 5,
      todayPurchases: 2,
      todayRevenue: 80000,
    });
    expect(body.chartPayments).toHaveLength(1);
    expect(body.chartPayments[0]).toEqual({
      amount: 50000,
      created_at: '2026-10-01T00:00:00.000Z',
    });
    // 민감 정보 미노출 검증
    expect(body.chartPayments[0]).not.toHaveProperty('card_number');
    expect(body.chartPayments[0]).not.toHaveProperty('billing_key');
  });

  it('3. Firestore 집계 쿼리 실패 시 500 반환', async () => {
    mockUsersCountGet.mockRejectedValue(new Error('DB connection failure'));

    const res = await GET(createReq());
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('Failed to fetch dashboard stats');
  });
});
