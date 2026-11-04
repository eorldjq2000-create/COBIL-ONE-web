import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';

const mockDocGet = vi.fn();
const mockDocSet = vi.fn();

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: mockDocGet,
        set: mockDocSet,
      })),
    })),
  },
}));

const superAdminSession = {
  uid: 'super_admin_123',
  email: 'super@cobil.kr',
  role: 'admin',
  sessionToken: 'token',
  superAdmin: true,
};

const regularAdminSession = {
  ...superAdminSession,
  uid: 'regular_admin_123',
  email: 'admin@cobil.kr',
  superAdmin: false,
};

const createReq = (method: string, body?: any) =>
  new NextRequest('http://localhost:3000/api/admin/feature-flags/global', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });

describe('global feature-flags docai route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession);
  });

  it('일반 관리자 {isDocAiReady:true} -> 403 및 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce(regularAdminSession);
    const res = await POST(createReq('POST', { isDocAiReady: true }));
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('최고관리자 {isDocAiReady:true} -> 200, set 인자에 isAutoPayReady 없음, 감사 인자 정확', async () => {
    const res = await POST(createReq('POST', { isDocAiReady: true }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.flags).toEqual({ isDocAiReady: true });
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ isDocAiReady: true }),
      { merge: true }
    );
    const setArg = mockDocSet.mock.calls[0][0];
    expect(setArg).not.toHaveProperty('isAutoPayReady');
    expect(logAuditEvent).toHaveBeenCalledWith(
      'UPDATE_GLOBAL_FEATURE_FLAGS',
      superAdminSession,
      { isDocAiReady: true }
    );
  });

  it('유효하지 않은 본문 변형 8종 -> 400 및 쓰기 0회', async () => {
    const invalidBodies = [
      { isDocAiReady: 'true' },
      { isDocAiReady: 1 },
      { isDocAiReady: null },
      {},
      { isDocAiReady: true, isAutoPayReady: true },
      { unknownFlag: true },
      JSON.parse('{"__proto__":{}}'),
      [],
    ];

    for (const b of invalidBodies) {
      const res = await POST(createReq('POST', b));
      expect(res.status).toBe(400);
      expect(mockDocSet).not.toHaveBeenCalled();
    }
  });

  it('GET: 문서에 isDocAiReady:true 존재 시 플래그 상태 정확히 반환', async () => {
    mockDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ isDocAiReady: true }),
    });
    const res = await GET(createReq('GET'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.flags.isDocAiReady).toBe(true);
    expect(data.flags.isAutoPayReady).toBe(false);
  });

  it('GET: 문서 부재 시 모든 플래그 false', async () => {
    mockDocGet.mockResolvedValueOnce({ exists: false, data: () => ({}) });
    const res = await GET(createReq('GET'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.flags).toEqual({
      isAutoPayReady: false,
      isDocAiReady: false,
    });
  });
});
