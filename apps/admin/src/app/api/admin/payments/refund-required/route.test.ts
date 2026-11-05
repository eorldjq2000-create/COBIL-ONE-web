import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { REFUND_REQUIRED_STATUSES, VALIDATION_ERROR_TO_REFUND_STATUS } from '@/lib/billing/refundRequiredStatuses';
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

  it('관리자 호출 시 환불 상태 in 조건 및 limit(200)을 조회하고 메모리 정렬 및 카드 정보 미노출을 보장한다', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      userData: { role: 'admin' },
      status: 200,
    });

    const fakeDocs = [
      {
        id: 'doc_older',
        data: () => ({
          company_code: 'COMP_OLD', uid: 'user_old', amount: 50000,
          status: 'EXPIRED_PAID_REFUND_REQUIRED', error: 'Paid after expiration',
          card_number: '9410-****-****-1234', card_cvc: '123', buyer_phone: '010-0000-0000', customer_secret: 'secret_leak',
          created_at: { toDate: () => new Date('2026-09-01T00:00:00Z') },
          updated_at: { toDate: () => new Date('2026-09-01T12:00:00Z') },
        }),
      },
      {
        id: 'doc_newer',
        data: () => ({
          company_code: 'COMP_NEW', uid: 'user_new', amount: 88000,
          status: 'COMPANY_NOT_FOUND_REFUND_REQUIRED', error: 'No company found',
          card_number: '1234-****-****-5678',
          created_at: { toDate: () => new Date('2026-09-02T00:00:00Z') },
          updated_at: { toDate: () => new Date('2026-09-02T12:00:00Z') },
        }),
      },
      {
        id: 'doc_minimal',
        data: () => ({ status: 'LEGACY_PENDING_REVIEW_REQUIRED', card_type: 'CREDIT' }),
      },
    ];

    mockGet.mockResolvedValue({ docs: fakeDocs });

    const req = new NextRequest('http://localhost:3000/api/admin/payments/refund-required');
    const res = await GET(req);

    expect(res.status).toBe(200);

    expect(mockCollection).toHaveBeenCalledWith('PendingPayments');
    expect(mockWhere).toHaveBeenCalledWith('status', 'in', REFUND_REQUIRED_STATUSES);
    const validationErrors = [
      'AMOUNT_MISMATCH',
      'INVALID_CURRENCY',
      'INVALID_STORE_ID',
      'INVALID_AMOUNT_SOURCE',
      'INVALID_PENDING_DATA',
      'PAYMENT_EXPIRED',
    ] as const;
    for (const errCode of validationErrors) {
      const expectedStatus = VALIDATION_ERROR_TO_REFUND_STATUS[errCode];
      expect(REFUND_REQUIRED_STATUSES).toContain(expectedStatus);
    }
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

  it('고객앱에서 정의하는 모든 _REFUND_REQUIRED 상태가 관리자 목록에 포함되어 있다', () => {
    const fs = require('fs');
    const path = require('path');

    const root = fs.existsSync(path.resolve(process.cwd(), 'src/lib/billing/applySubscriptionPayment.ts'))
      ? process.cwd()
      : path.resolve(process.cwd(), '../..');
    const customerAppFiles = [
      path.join(root, 'src/lib/billing/applySubscriptionPayment.ts'),
      path.join(root, 'src/app/api/portone/webhook/paymentResolver.ts'),
    ];

    const customerRefundStatuses = new Set<string>();
    for (const filePath of customerAppFiles) {
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf8');
        const matches = content.match(/[A-Z0-9_]+_REFUND_REQUIRED/g) || [];
        matches.forEach((status: string) => customerRefundStatuses.add(status));
      }
    }

    expect(customerRefundStatuses.size).toBeGreaterThan(0);
    for (const status of customerRefundStatuses) {
      expect(
        REFUND_REQUIRED_STATUSES as readonly string[],
        `고객앱 상태 ${status}가 관리자 REFUND_REQUIRED_STATUSES에 누락되었습니다`
      ).toContain(status);
    }
  });
});
