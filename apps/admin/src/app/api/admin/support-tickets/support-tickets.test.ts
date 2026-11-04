import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { POST } from './[id]/reply/route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { adminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true, limit: 60, remaining: 59, reset: 0 }),
}));

const mockTransaction = { get: vi.fn(), update: vi.fn(), set: vi.fn() };
const mockNotifDoc = vi.fn((id: string) => ({ id, path: `Notifications/${id}` }));
const mockUserDoc = vi.fn((id: string) => ({ id, collection: vi.fn(() => ({ doc: mockNotifDoc })) }));
const mockTicketDoc = vi.fn((id: string) => ({ id, path: `SupportTickets/${id}` }));
const mockGet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    runTransaction: vi.fn(async (cb: any) => cb(mockTransaction)),
    collection: vi.fn((colName: string) => {
      if (colName === 'SupportTickets') {
        return {
          doc: mockTicketDoc,
          orderBy: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ get: mockGet }) }),
        };
      }
      return { doc: mockUserDoc };
    }),
  },
}));

describe('Admin Support Tickets API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_test_uid', email: 'admin@cobil.kr', role: 'admin', sessionToken: 'token' });
    vi.mocked(logAuditEvent).mockResolvedValue(true);
  });

  describe('POST /api/admin/support-tickets/[id]/reply', () => {
    const postReq = (body: any) =>
      new NextRequest('http://localhost:3000/api/admin/support-tickets/ticket_1/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

    it('1. 관리자 아님(verifyAdmin AUTH_FORBIDDEN) -> 403 & 부수효과 0회', async () => {
      vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_FORBIDDEN: 관리자 권한 없음'));
      const res = await POST(postReq({ reply: '답변' }), { params: Promise.resolve({ id: 'ticket_1' }) });
      expect(res.status).toBe(403);
      expect(adminDb.runTransaction).not.toHaveBeenCalled();
      expect(mockTransaction.set).not.toHaveBeenCalled();
      expect(logAuditEvent).not.toHaveBeenCalled();
    });

    it('2. reply 빈 값 -> 400 & 트랜잭션 0회', async () => {
      const res = await POST(postReq({ reply: '   ' }), { params: Promise.resolve({ id: 'ticket_1' }) });
      expect(res.status).toBe(400);
      expect(adminDb.runTransaction).not.toHaveBeenCalled();
    });

    it('3. 티켓 없음 -> 404 & 알림/감사 0회', async () => {
      mockTransaction.get.mockResolvedValueOnce({ exists: false });
      const res = await POST(postReq({ reply: '정상 답변입니다.' }), { params: Promise.resolve({ id: 'ticket_nonexistent' }) });
      expect(res.status).toBe(404);
      expect(mockTransaction.set).not.toHaveBeenCalled();
      expect(logAuditEvent).not.toHaveBeenCalled();
    });

    it('4. 첫 답변(status open) -> closed/reply/first_replied_at 갱신, 알림 set 1회, SUPPORT_TICKET_REPLY 감사', async () => {
      mockTransaction.get
        .mockResolvedValueOnce({ exists: true, data: () => ({ status: 'open', uid: 'cust_1', title: '문의제목', company_code: 'COMP_A' }) })
        .mockResolvedValueOnce({ exists: true, data: () => ({ email: 'cust@cobil.kr' }) });

      const res = await POST(postReq({ reply: '첫 답변 본문' }), { params: Promise.resolve({ id: 'ticket_1' }) });
      const data = await res.json();
      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.first).toBe(true);
      expect(data.notified).toBe(true);
      expect(mockTransaction.update).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ reply: '첫 답변 본문', status: 'closed', replied_by: 'admin_test_uid', first_replied_at: expect.anything() })
      );
      expect(mockTransaction.set).toHaveBeenCalledTimes(1);
      expect(logAuditEvent).toHaveBeenCalledWith('SUPPORT_TICKET_REPLY', expect.anything(), expect.objectContaining({ targetId: 'ticket_1', notified: true }));
    });

    it('5. 수정(status closed) -> first_replied_at 미포함, 알림 0회, SUPPORT_TICKET_REPLY_EDIT 감사', async () => {
      mockTransaction.get.mockResolvedValueOnce({ exists: true, data: () => ({ status: 'closed', uid: 'cust_1', title: '문의' }) });
      const res = await POST(postReq({ reply: '수정된 답변' }), { params: Promise.resolve({ id: 'ticket_1' }) });
      const data = await res.json();
      expect(res.status).toBe(200);
      expect(data.first).toBe(false);
      expect(data.notified).toBe(false);
      expect(mockTransaction.set).not.toHaveBeenCalled();
      const updatePayload = mockTransaction.update.mock.calls[0][1];
      expect(updatePayload.first_replied_at).toBeUndefined();
      expect(logAuditEvent).toHaveBeenCalledWith('SUPPORT_TICKET_REPLY_EDIT', expect.anything(), expect.anything());
    });

    it('6. 고객 Users 문서 없음 -> 티켓은 저장, 알림 0회, notified: false', async () => {
      mockTransaction.get
        .mockResolvedValueOnce({ exists: true, data: () => ({ status: 'open', uid: 'cust_deleted', title: '문의' }) })
        .mockResolvedValueOnce({ exists: false });
      const res = await POST(postReq({ reply: '답변' }), { params: Promise.resolve({ id: 'ticket_1' }) });
      const data = await res.json();
      expect(data.notified).toBe(false);
      expect(mockTransaction.set).not.toHaveBeenCalled();
    });

    it('7. 감사 실패(logAuditEvent false) -> 200 + audited: false', async () => {
      mockTransaction.get.mockResolvedValueOnce({ exists: true, data: () => ({ status: 'closed', uid: 'cust_1' }) });
      vi.mocked(logAuditEvent).mockResolvedValueOnce(false);
      const res = await POST(postReq({ reply: '답변' }), { params: Promise.resolve({ id: 'ticket_1' }) });
      const data = await res.json();
      expect(res.status).toBe(200);
      expect(data.audited).toBe(false);
    });
  });

  describe('GET /api/admin/support-tickets', () => {
    it('8. GET status=open 필터 결과에 closed 없음 & 시각이 ms 숫자', async () => {
      mockGet.mockResolvedValueOnce({
        docs: [
          { id: 't1', data: () => ({ status: 'open', title: '오픈 티켓', created_at: { toMillis: () => 1711234000000 } }) },
          { id: 't2', data: () => ({ status: 'closed', title: '종료 티켓', created_at: { toMillis: () => 1711235000000 } }) },
        ],
      });
      const req = new NextRequest('http://localhost:3000/api/admin/support-tickets?status=open');
      const res = await GET(req);
      const data = await res.json();
      expect(res.status).toBe(200);
      expect(data.tickets).toHaveLength(1);
      expect(data.tickets[0].id).toBe('t1');
      expect(typeof data.tickets[0].created_at_ms).toBe('number');
      expect(data.tickets[0].created_at_ms).toBe(1711234000000);
    });

    it('9. GET status=ANSWERED -> 400 오류 반환', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/support-tickets?status=ANSWERED');
      const res = await GET(req);
      expect(res.status).toBe(400);
    });
  });
});
