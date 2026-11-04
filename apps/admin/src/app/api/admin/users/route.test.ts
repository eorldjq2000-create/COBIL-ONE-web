import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { verifyAdmin } from '@/lib/api-auth';
import { adminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/api-auth', () => ({
  verifyAdmin: vi.fn(),
}));

const {
  mockCountGet,
  mockCount,
  mockDocGet,
  mockQueryGet,
  mockLimit,
  mockOffset,
  mockOrderBy,
} = vi.hoisted(() => {
  const mockCountGet = vi.fn();
  const mockCount = vi.fn(() => ({ get: mockCountGet }));
  const mockDocGet = vi.fn();
  const mockQueryGet = vi.fn();
  const mockLimit = vi.fn(() => ({ get: mockQueryGet }));
  const mockOffset = vi.fn(() => ({ limit: mockLimit }));
  const mockOrderBy = vi.fn(() => ({ offset: mockOffset }));
  return {
    mockCountGet,
    mockCount,
    mockDocGet,
    mockQueryGet,
    mockLimit,
    mockOffset,
    mockOrderBy,
  };
});

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      count: mockCount,
      orderBy: mockOrderBy,
    })),
  },
}));

describe('GET /api/admin/users', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      userData: { role: 'admin' },
      status: 200,
    });
  });

  const createReq = (url = 'http://localhost:3000/api/admin/users?page=1&limit=50') =>
    new NextRequest(url);

  it('1. 비관리자/차단(is_blocked)/탈퇴 관리자 접근 시 거부(401/403) 및 DB 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      error: 'Forbidden: Admin access required',
      status: 403,
    });

    const res = await GET(createReq());
    expect(res.status).toBe(403);
    expect(mockCount).not.toHaveBeenCalled();
    expect(mockOrderBy).not.toHaveBeenCalled();
  });

  it('2. 정상 관리자 요청 시 사용자 목록 및 페이지네이션 200 반환', async () => {
    mockCountGet.mockResolvedValue({ data: () => ({ count: 45 }) });
    mockQueryGet.mockResolvedValue([
      {
        id: 'user_001',
        data: () => ({
          email: 'user1@cobil.kr',
          role: 'user',
          company_code: 'COMP_01',
        }),
      },
    ]);

    const res = await GET(createReq('http://localhost:3000/api/admin/users?page=1&limit=20'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.pagination).toEqual({
      total: 45,
      page: 1,
      limit: 20,
      totalPages: 3,
      hasMore: true,
    });
    expect(body.users).toHaveLength(1);
    expect(body.users[0].id).toBe('user_001');
    expect(mockOffset).toHaveBeenCalledWith(0);
    expect(mockLimit).toHaveBeenCalledWith(20);
  });

  it('3. 2페이지 요청 시 offset 및 limit 계산 검증', async () => {
    mockCountGet.mockResolvedValue({ data: () => ({ count: 100 }) });
    mockQueryGet.mockResolvedValue([]);

    const res = await GET(createReq('http://localhost:3000/api/admin/users?page=3&limit=25'));
    expect(res.status).toBe(200);
    expect(mockOffset).toHaveBeenCalledWith(50); // (3-1) * 25
    expect(mockLimit).toHaveBeenCalledWith(25);
  });

  it('4. Firestore 쿼리 에러 발생 시 500 반환', async () => {
    mockCountGet.mockRejectedValue(new Error('DB Timeout'));

    const res = await GET(createReq());
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('Failed to fetch users');
  });
});
