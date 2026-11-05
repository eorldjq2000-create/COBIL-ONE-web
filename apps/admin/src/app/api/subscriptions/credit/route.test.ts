import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/api-auth';
import { logAuditEvent } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/api-auth', () => ({ verifyAdmin: vi.fn() }));
vi.mock('@/lib/auth/verifyAdmin', () => ({ logAuditEvent: vi.fn().mockResolvedValue(true) }));

const mockCompanyDocGet = vi.fn();
const mockCompanyDocUpdate = vi.fn();
const mockUserDocUpdate = vi.fn();
const mockUsersGet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({ get: mockCompanyDocGet, update: mockCompanyDocUpdate })),
        };
      }
      if (colName === 'Users') {
        return { where: vi.fn().mockReturnThis(), get: mockUsersGet };
      }
      return { doc: vi.fn() };
    }),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    increment: vi.fn((val: number) => ({ _methodName: 'FieldValue.increment', operand: val })),
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
  },
}));

describe('Subscriptions Credit Grant API Route', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
  });

  it('should return 401 when admin verification fails', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost:3000/api/subscriptions/credit', {
      method: 'POST',
      body: JSON.stringify({ companyId: 'comp_123', creditAmount: 50000 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockCompanyDocUpdate).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('should return 403 when user is not an admin', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ error: 'Forbidden', status: 403 });
    const req = new NextRequest('http://localhost:3000/api/subscriptions/credit', {
      method: 'POST',
      body: JSON.stringify({ companyId: 'comp_123', creditAmount: 50000 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockCompanyDocUpdate).not.toHaveBeenCalled();
  });

  it('should return 400 when companyId is missing or creditAmount is not a number', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', userData: { role: 'admin' }, superAdmin: true, status: 200 } as any);
    const req1 = new NextRequest('http://localhost:3000/api/subscriptions/credit', {
      method: 'POST',
      body: JSON.stringify({ creditAmount: 50000 }),
    });
    expect((await POST(req1)).status).toBe(400);

    const req2 = new NextRequest('http://localhost:3000/api/subscriptions/credit', {
      method: 'POST',
      body: JSON.stringify({ companyId: 'comp_123', creditAmount: '50000' }),
    });
    expect((await POST(req2)).status).toBe(400);
    expect(mockCompanyDocUpdate).not.toHaveBeenCalled();
  });

  it('증감 0·정수 아님(1.5)·절대값 100만 초과 시 400 반환', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', userData: { role: 'admin' }, superAdmin: true, status: 200 } as any);

    // 0
    const reqZero = new NextRequest('http://localhost:3000/api/subscriptions/credit', {
      method: 'POST',
      body: JSON.stringify({ companyId: 'comp_123', creditAmount: 0 }),
    });
    expect((await POST(reqZero)).status).toBe(400);

    // 1.5 (정수 아님)
    const reqFloat = new NextRequest('http://localhost:3000/api/subscriptions/credit', {
      method: 'POST',
      body: JSON.stringify({ companyId: 'comp_123', creditAmount: 1.5 }),
    });
    expect((await POST(reqFloat)).status).toBe(400);

    // 1,000,001 (100만 초과)
    const reqExceedPos = new NextRequest('http://localhost:3000/api/subscriptions/credit', {
      method: 'POST',
      body: JSON.stringify({ companyId: 'comp_123', creditAmount: 1000001 }),
    });
    expect((await POST(reqExceedPos)).status).toBe(400);

    // -1,000,001 (음수 100만 초과)
    const reqExceedNeg = new NextRequest('http://localhost:3000/api/subscriptions/credit', {
      method: 'POST',
      body: JSON.stringify({ companyId: 'comp_123', creditAmount: -1000001 }),
    });
    expect((await POST(reqExceedNeg)).status).toBe(400);
    expect(mockCompanyDocUpdate).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('should return 404 when company does not exist in Firestore', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', userData: { role: 'admin' }, superAdmin: true, status: 200 } as any);
    mockCompanyDocGet.mockResolvedValue({ exists: false });
    const req = new NextRequest('http://localhost:3000/api/subscriptions/credit', {
      method: 'POST',
      body: JSON.stringify({ companyId: 'non_existent', creditAmount: 10000 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
    expect(mockCompanyDocUpdate).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('정상 크레딧 조정: 회사 및 마스터 유저 업데이트 및 감사로그 1회 기록', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', userData: { role: 'admin', email: 'admin@cobil.kr' }, superAdmin: true, status: 200 } as any);
    mockCompanyDocGet.mockResolvedValue({ exists: true, data: () => ({ serviceCredits: 10000 }) });
    mockCompanyDocUpdate.mockResolvedValue(undefined);
    mockUsersGet.mockResolvedValue([{ ref: { update: mockUserDocUpdate } }]);

    const req = new NextRequest('http://localhost:3000/api/subscriptions/credit', {
      method: 'POST',
      body: JSON.stringify({ companyId: 'comp_123', creditAmount: 25000, reason: 'SLA Compensation' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    expect(mockCompanyDocUpdate).toHaveBeenCalledWith(expect.objectContaining({ last_credit_reason: 'SLA Compensation' }));
    expect(logAuditEvent).toHaveBeenCalledTimes(1);
    expect(logAuditEvent).toHaveBeenCalledWith(
      'CREDIT_ADJUSTED',
      { uid: 'admin_1', email: 'admin@cobil.kr' },
      expect.objectContaining({
        targetId: 'comp_123',
        companyId: 'comp_123',
        previousCredits: 10000,
        creditAmount: 25000,
        newCredits: 35000,
        reason: 'SLA Compensation',
      })
    );
  });
});
