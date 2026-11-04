import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PATCH } from './route';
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
  mockPaymentDocUpdate,
  mockUserDocUpdate,
} = vi.hoisted(() => {
  const mockCountGet = vi.fn();
  const mockCount = vi.fn(() => ({ get: mockCountGet }));
  const mockDocGet = vi.fn();
  const mockQueryGet = vi.fn();
  const mockLimit = vi.fn(() => ({ get: mockQueryGet }));
  const mockOffset = vi.fn(() => ({ limit: mockLimit }));
  const mockOrderBy = vi.fn(() => ({ offset: mockOffset }));
  const mockPaymentDocUpdate = vi.fn().mockResolvedValue({});
  const mockUserDocUpdate = vi.fn().mockResolvedValue({});
  return {
    mockCountGet,
    mockCount,
    mockDocGet,
    mockQueryGet,
    mockLimit,
    mockOffset,
    mockOrderBy,
    mockPaymentDocUpdate,
    mockUserDocUpdate,
  };
});

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => {
      if (name === 'payments') {
        return {
          count: mockCount,
          orderBy: mockOrderBy,
          doc: vi.fn(() => ({
            update: mockPaymentDocUpdate,
          })),
        };
      }
      if (name === 'Users') {
        return {
          doc: vi.fn(() => ({
            update: mockUserDocUpdate,
          })),
        };
      }
      return {
        doc: vi.fn(() => ({})),
      };
    }),
  },
}));

describe('Admin Payments API (/api/admin/payments)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      userData: { role: 'admin' },
      status: 200,
    });
  });

  describe('GET /api/admin/payments', () => {
    const createReq = (url = 'http://localhost:3000/api/admin/payments?page=1&limit=20') =>
      new NextRequest(url);

    it('1. 비관리자/차단(is_blocked)/탈퇴 관리자 접근 시 거부(401/403) 및 DB 조회 0회', async () => {
      vi.mocked(verifyAdmin).mockResolvedValue({
        error: 'ACCOUNT_BLOCKED',
        status: 403,
      });

      const res = await GET(createReq());
      expect(res.status).toBe(403);
      expect(mockCount).not.toHaveBeenCalled();
      expect(mockOrderBy).not.toHaveBeenCalled();
    });

    it('2. 정상 관리자 호출 시 결제 목록 및 페이지네이션 반환', async () => {
      mockCountGet.mockResolvedValue({ data: () => ({ count: 50 }) });
      mockQueryGet.mockResolvedValue([
        {
          id: 'pay_001',
          data: () => ({
            amount: 55000,
            status: 'paid',
            company_code: 'COMP_01',
          }),
        },
      ]);

      const res = await GET(createReq('http://localhost:3000/api/admin/payments?page=2&limit=10'));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.pagination).toEqual({
        total: 50,
        page: 2,
        limit: 10,
        totalPages: 5,
        hasMore: true,
      });
      expect(body.payments).toHaveLength(1);
      expect(body.payments[0].id).toBe('pay_001');
      expect(mockOffset).toHaveBeenCalledWith(10);
      expect(mockLimit).toHaveBeenCalledWith(10);
    });

    it('BUG: 결제 목록(GET) 응답에 card_number, billing_key, card_cvc 등 민감 필드 마스킹/제외 처리 누락', async () => {
      mockCountGet.mockResolvedValue({ data: () => ({ count: 1 }) });
      mockQueryGet.mockResolvedValue([
        {
          id: 'pay_leak',
          data: () => ({
            amount: 50000,
            card_number: '1234-5678-9012-3456',
            billing_key: 'bill_key_secret',
            card_cvc: '123',
            customer_secret: 'sec_123',
          }),
        },
      ]);

      const res = await GET(createReq());
      const body = await res.json();
      expect(body.payments[0]).not.toHaveProperty('card_number');
      expect(body.payments[0]).not.toHaveProperty('billing_key');
      expect(body.payments[0]).not.toHaveProperty('card_cvc');
      expect(body.payments[0]).not.toHaveProperty('customer_secret');
    });
  });

  describe('PATCH /api/admin/payments', () => {
    const createReq = (body: any) =>
      new NextRequest('http://localhost:3000/api/admin/payments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

    it('3. 필수 파라미터 누락 시 400 반환 및 DB 0회', async () => {
      const res = await PATCH(createReq({ payment_id: 'pay_1' }));
      expect(res.status).toBe(400);
      expect(mockPaymentDocUpdate).not.toHaveBeenCalled();
      expect(mockUserDocUpdate).not.toHaveBeenCalled();
    });

    it('4. 환불(refunded) 상태 변경 시 결제 상태 업데이트 및 유저 구독 만료 처리', async () => {
      const res = await PATCH(
        createReq({
          payment_id: 'pay_001',
          status: 'refunded',
          user_id: 'user_target',
        })
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(mockPaymentDocUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'refunded' })
      );
      expect(mockUserDocUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ subscriptionStatus: 'EXPIRED' })
      );
    });
  });
});
