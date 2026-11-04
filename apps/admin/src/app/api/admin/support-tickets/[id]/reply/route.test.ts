import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { adminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    NextResponse.json({ error: msg }, { status }),
  logAuditEvent: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP'),
  },
}));

const { mockRunTransaction, mockDocGet, mockDocUpdate, mockDocSet } = vi.hoisted(() => ({
  mockRunTransaction: vi.fn(),
  mockDocGet: vi.fn(),
  mockDocUpdate: vi.fn(),
  mockDocSet: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn((id: string) => ({
        id,
        collection: vi.fn(() => ({
          doc: vi.fn((subId: string) => ({ id: subId })),
        })),
      })),
    })),
    runTransaction: mockRunTransaction,
  },
}));

describe('POST /api/admin/support-tickets/[id]/reply', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
    });
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/admin/support-tickets/TICK-001/reply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('1. 비인증 사용자 접근 시 401 거부 및 트랜잭션 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_MISSING: Token required'));
    const req = createReq({ reply: '답변 내용입니다.' });
    const res = await POST(req, { params: Promise.resolve({ id: 'TICK-001' }) });
    expect(res.status).toBe(401);
    expect(mockRunTransaction).not.toHaveBeenCalled();
  });

  it('2. 정지된 관리자(is_blocked) 접근 시 403 거부 및 트랜잭션 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FORBIDDEN: ACCOUNT_BLOCKED'));
    const req = createReq({ reply: '답변 내용입니다.' });
    const res = await POST(req, { params: Promise.resolve({ id: 'TICK-001' }) });
    expect(res.status).toBe(403);
    expect(mockRunTransaction).not.toHaveBeenCalled();
  });

  it('3. 탈퇴한 관리자(WITHDRAWN) 접근 시 403 거부 및 트랜잭션 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FORBIDDEN: ACCOUNT_WITHDRAWN'));
    const req = createReq({ reply: '답변 내용입니다.' });
    const res = await POST(req, { params: Promise.resolve({ id: 'TICK-001' }) });
    expect(res.status).toBe(403);
    expect(mockRunTransaction).not.toHaveBeenCalled();
  });

  it('4. Admins 문서 부재 관리자 접근 시 403 거부 및 트랜잭션 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FORBIDDEN: User does not possess admin privileges.'));
    const req = createReq({ reply: '답변 내용입니다.' });
    const res = await POST(req, { params: Promise.resolve({ id: 'TICK-001' }) });
    expect(res.status).toBe(403);
    expect(mockRunTransaction).not.toHaveBeenCalled();
  });

  it('5. 유효하지 않은 티켓 ID 요청 시 400 반환 및 트랜잭션 0회', async () => {
    const req = createReq({ reply: '답변 내용입니다.' });
    const res = await POST(req, { params: Promise.resolve({ id: '   ' }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('유효하지 않은 문의 ID');
    expect(mockRunTransaction).not.toHaveBeenCalled();
  });

  it('6. 답변 내용 누락/빈 값 요청 시 400 반환 및 트랜잭션 0회', async () => {
    const req = createReq({ reply: '   ' });
    const res = await POST(req, { params: Promise.resolve({ id: 'TICK-001' }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBeDefined();
    expect(mockRunTransaction).not.toHaveBeenCalled();
  });

  it('7. 존재하지 않는 티켓 대상 답변 시 404 반환', async () => {
    mockRunTransaction.mockImplementation(async (cb: any) => {
      const fakeTx = {
        get: vi.fn().mockResolvedValue({ exists: false }),
        update: mockDocUpdate,
        set: mockDocSet,
      };
      return cb(fakeTx);
    });

    const req = createReq({ reply: '정상 답변 내용입니다.' });
    const res = await POST(req, { params: Promise.resolve({ id: 'TICK-NONEXISTENT' }) });
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toContain('NOT_FOUND');
  });

  it('8. 정상 첫 답변 등록 시 200 반환, 티켓 갱신 및 알림 생성, 감사로그 기록', async () => {
    mockRunTransaction.mockImplementation(async (cb: any) => {
      const fakeTx = {
        get: vi.fn().mockImplementation((ref: any) => {
          if (ref.id === 'user_123') {
            return Promise.resolve({ exists: true, data: () => ({ email: 'cust@cobil.kr' }) });
          }
          return Promise.resolve({
            exists: true,
            data: () => ({ status: 'open', title: '환불 문의', uid: 'user_123' }),
          });
        }),
        update: mockDocUpdate,
        set: mockDocSet,
      };
      return cb(fakeTx);
    });

    const req = createReq({ reply: '환불 안내 드립니다.' });
    const res = await POST(req, { params: Promise.resolve({ id: 'TICK-001' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.first).toBe(true);
    expect(mockDocUpdate).toHaveBeenCalled();
    expect(logAuditEvent).toHaveBeenCalledWith('SUPPORT_TICKET_REPLY', expect.anything(), expect.anything());
  });
});
