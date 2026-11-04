import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST, DELETE } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

const mockNoteAdd = vi.fn();
const mockNoteDelete = vi.fn();
const mockNoteGet = vi.fn();
const mockNotesSnapshot = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => ({
      doc: vi.fn((docId: string) => ({
        collection: vi.fn((subCol: string) => ({
          orderBy: vi.fn(() => ({
            limit: vi.fn(() => ({
              get: mockNotesSnapshot,
            })),
          })),
          add: mockNoteAdd,
          doc: vi.fn((noteId: string) => ({
            get: mockNoteGet,
            delete: mockNoteDelete,
          })),
        })),
      })),
    })),
  },
}));

describe('Notes API (/api/admin/companies/[code]/notes)', () => {
  const adminSession = { uid: 'adm_1', email: 'admin@cobil.com', role: 'admin' };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkRateLimit).mockResolvedValue({ success: true } as any);
  });

  it('1. 인증 실패 시 401 반환', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_FAILED'));
    const req = new NextRequest('http://localhost:3000/api/admin/companies/COMP_01/notes', { method: 'POST', body: JSON.stringify({ content: '메모' }) });
    const res = await POST(req, { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(401);
  });

  it('2. POST: 빈 메모 내용은 400 반환', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce(adminSession as any);
    const req = new NextRequest('http://localhost:3000/api/admin/companies/COMP_01/notes', { method: 'POST', body: JSON.stringify({ content: '   ' }) });
    const res = await POST(req, { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(400);
  });

  it('3. POST: 정상 메모 등록 시 AdminNotes 추가 및 감사로그 기록', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce(adminSession as any);
    mockNoteAdd.mockResolvedValueOnce({ id: 'note_123' });

    const req = new NextRequest('http://localhost:3000/api/admin/companies/COMP_01/notes', {
      method: 'POST',
      body: JSON.stringify({ content: '고객사 특이사항 안내' }),
    });
    const res = await POST(req, { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBe('note_123');
    expect(mockNoteAdd).toHaveBeenCalled();
    expect(logAuditEvent).toHaveBeenCalledWith('CREATE_COMPANY_NOTE', adminSession, expect.objectContaining({
      company_code: 'COMP_01',
      noteId: 'note_123',
    }));
  });

  it('4. DELETE: 메모 삭제 및 감사로그 기록', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce(adminSession as any);
    mockNoteGet.mockResolvedValueOnce({ exists: true });
    mockNoteDelete.mockResolvedValueOnce(undefined);

    const req = new NextRequest('http://localhost:3000/api/admin/companies/COMP_01/notes?noteId=note_123', { method: 'DELETE' });
    const res = await DELETE(req, { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    expect(mockNoteDelete).toHaveBeenCalled();
    expect(logAuditEvent).toHaveBeenCalledWith('DELETE_COMPANY_NOTE', adminSession, expect.objectContaining({
      company_code: 'COMP_01',
      noteId: 'note_123',
    }));
  });

  it('5. GET: 메모 목록 조회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce(adminSession as any);
    mockNotesSnapshot.mockResolvedValueOnce({
      docs: [
        { id: 'n1', data: () => ({ content: '메모1', author_email: 'a@c.com', created_at: null }) },
      ],
    });

    const req = new NextRequest('http://localhost:3000/api/admin/companies/COMP_01/notes');
    const res = await GET(req, { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.notes).toHaveLength(1);
    expect(body.notes[0].content).toBe('메모1');
  });
});
