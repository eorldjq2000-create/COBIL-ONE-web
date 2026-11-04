import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { REFUND_REQUIRED_STATUSES } from '@/lib/billing/refundRequiredStatuses';
import { verifyAdmin } from '@/lib/api-auth';

const { mockGet, mockLimit, mockWhere, mockCollection } = vi.hoisted(() => {
  const mockGet = vi.fn();
  const mockLimit = vi.fn(() => ({ get: mockGet }));
  const mockWhere = vi.fn(() => ({ limit: mockLimit }));
  const mockCollection = vi.fn(() => ({ where: mockWhere }));
  return { mockGet, mockLimit, mockWhere, mockCollection };
});

vi.mock('@/lib/api-auth', () => ({
  verifyAdmin: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: mockCollection,
  },
}));

describe('GET /api/admin/payments/refund-required', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('비관리자 접근 시 권한 오류를 반환하고 DB 조회를 0회 수행한다', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      error: 'Forbidden: Admin access required',
      status: 403,
    });

    const req = new NextRequest('http://localhost:3000/api/admin/payments/refund-required');
    const res = await GET(req);

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body).toEqual({ error: 'Forbidden: Admin access required' });
    expect(mockCollection).not.toHaveBeenCalled();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('인증 실패(401) 시 즉시 거부되고 DB 조회를 0회 수행한다', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      error: 'Unauthorized',
      status: 401,
    });

    const req = new NextRequest('http://localhost:3000/api/admin/payments/refund-required');
    const res = await GET(req);

    expect(res.status).toBe(401);
    expect(mockCollection).not.toHaveBeenCalled();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('관리자 호출 시 10개 상태 in 조건 및 limit(200)을 조회하고 메모리 정렬 및 카드 정보 미노출을 보장한다', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      userData: { role: 'admin' },
      status: 200,
    });

    const fakeDocs = [
      {
        id: 'doc_older',
        data: () => ({
          company_code: 'COMP_OLD',
          uid: 'user_old',
          amount: 50000,
          status: 'EXPIRED_PAID_REFUND_REQUIRED',
          error: 'Paid after expiration',
          card_number: '9410-****-****-1234',
          card_cvc: '123',
          buyer_phone: '010-0000-0000',
          customer_secret: 'secret_leak',
          created_at: { toDate: () => new Date('2026-09-01T00:00:00Z') },
          updated_at: { toDate: () => new Date('2026-09-01T12:00:00Z') },
        }),
      },
      {
        id: 'doc_newer',
        data: () => ({
          company_code: 'COMP_NEW',
          uid: 'user_new',
          amount: 88000,
          status: 'COMPANY_NOT_FOUND_REFUND_REQUIRED',
          error: 'No company found',
          card_number: '1234-****-****-5678',
          created_at: { toDate: () => new Date('2026-09-02T00:00:00Z') },
          updated_at: { toDate: () => new Date('2026-09-02T12:00:00Z') },
        }),
      },
      {
        id: 'doc_minimal',
        data: () => ({
          status: 'LEGACY_PENDING_REVIEW_REQUIRED',
          card_type: 'CREDIT',
        }),
      },
    ];

    mockGet.mockResolvedValue({ docs: fakeDocs });

    const req = new NextRequest('http://localhost:3000/api/admin/payments/refund-required');
    const res = await GET(req);

    expect(res.status).toBe(200);

    expect(mockCollection).toHaveBeenCalledWith('PendingPayments');
    expect(mockWhere).toHaveBeenCalledWith('status', 'in', [
      'COMPANY_NOT_FOUND_REFUND_REQUIRED',
      'EXPIRED_PAID_REFUND_REQUIRED',
      'RENEWAL_AMOUNT_MISMATCH_REFUND_REQUIRED',
      'REVISION_MISMATCH_REFUND_REQUIRED',
      'SEAT_BELOW_ASSIGNED_REFUND_REQUIRED',
      'SUPERSEDED_REFUND_REQUIRED',
      'LEGACY_PENDING_REVIEW_REQUIRED',
      'PAID_AFTER_FAILED_REFUND_REQUIRED',
      'UNMATCHED_PAID_REVIEW_REQUIRED',
      'RENEWAL_APPLY_FAILED_REVIEW_REQUIRED',
    ]);
    expect(REFUND_REQUIRED_STATUSES).toHaveLength(10);
    expect(mockLimit).toHaveBeenCalledWith(200);

    const body = await res.json();
    expect(body.items).toHaveLength(3);

    // updated_at 내림차순 정렬 확인 (doc_newer 가 doc_older 보다 먼저 와야 함)
    expect(body.items[0].paymentId).toBe('doc_newer');
    expect(body.items[1].paymentId).toBe('doc_older');
    expect(body.items[2].paymentId).toBe('doc_minimal');

    // 필드 구조 및 카드/개인정보 미노출 확인
    expect(body.items[0]).toEqual({
      paymentId: 'doc_newer',
      company_code: 'COMP_NEW',
      uid: 'user_new',
      amount: 88000,
      status: 'COMPANY_NOT_FOUND_REFUND_REQUIRED',
      error: 'No company found',
      created_at: '2026-09-02T00:00:00.000Z',
      updated_at: '2026-09-02T12:00:00.000Z',
    });
    expect(body.items[0]).not.toHaveProperty('card_number');

    expect(body.items[1]).not.toHaveProperty('card_number');
    expect(body.items[1]).not.toHaveProperty('card_cvc');
    expect(body.items[1]).not.toHaveProperty('buyer_phone');
    expect(body.items[1]).not.toHaveProperty('customer_secret');

    // 누락된 필드는 null
    expect(body.items[2]).toEqual({
      paymentId: 'doc_minimal',
      company_code: null,
      uid: null,
      amount: null,
      status: 'LEGACY_PENDING_REVIEW_REQUIRED',
      error: null,
      created_at: null,
      updated_at: null,
    });
  });

  it('Firestore 쿼리 실패 시 500 상태코드와 고정 에러 문구를 반환한다', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      userData: { role: 'admin' },
      status: 200,
    });
    mockGet.mockRejectedValue(new Error('Firestore connection timeout'));

    const req = new NextRequest('http://localhost:3000/api/admin/payments/refund-required');
    const res = await GET(req);

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ error: 'Failed to fetch refund-required payments' });
  });
});
