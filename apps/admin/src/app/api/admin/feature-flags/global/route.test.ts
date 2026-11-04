import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) => {
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  },
  logAuditEvent: vi.fn(),
}));

const mockDocSet = vi.fn();
const mockDocGet = vi.fn();
const mockFlagsDoc = vi.fn(() => ({
  set: mockDocSet,
  get: mockDocGet,
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => {
      if (name === 'SystemSettings') return { doc: mockFlagsDoc };
      return {};
    }),
  },
}));

describe('Global Feature Flags API (GET/POST /api/admin/feature-flags/global)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDocSet.mockResolvedValue({});
    mockDocGet.mockResolvedValue({ exists: false, data: () => ({}) });
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'superadmin_uid',
      email: 'super@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
    });
  });

  const createReq = (method: string, body?: any) =>
    new NextRequest('http://localhost:3000/api/admin/feature-flags/global', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  it('GET: 인증 실패 시 401', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING: token required'));
    const res = await GET(createReq('GET'));
    expect(res.status).toBe(401);
  });

  it('GET: 문서 부재 시 isAutoPayReady: false 반환', async () => {
    const res = await GET(createReq('GET'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.flags.isAutoPayReady).toBe(false);
  });

  it('GET: 문서 존재 시 해당 플래그 반환', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ isAutoPayReady: true }),
    });
    const res = await GET(createReq('GET'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.flags.isAutoPayReady).toBe(true);
  });

  it('POST: 인증 실패 시 401 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING: token required'));
    const res = await POST(createReq('POST', { isAutoPayReady: true }));
    expect(res.status).toBe(401);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('POST: superAdmin 아님 -> 403 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: false,
    });
    const res = await POST(createReq('POST', { isAutoPayReady: true }));
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('POST: 비불리언(문자열, 숫자, null) -> 400 & 쓰기 0회', async () => {
    let res = await POST(createReq('POST', { isAutoPayReady: 'true' }));
    expect(res.status).toBe(400);
    expect(mockDocSet).not.toHaveBeenCalled();

    res = await POST(createReq('POST', { isAutoPayReady: 1 }));
    expect(res.status).toBe(400);

    res = await POST(createReq('POST', { isAutoPayReady: null }));
    expect(res.status).toBe(400);

    res = await POST(createReq('POST', {}));
    expect(res.status).toBe(400);
  });

  it('POST: 정상 불리언 -> 200 & merge 저장 & logAuditEvent 호출', async () => {
    const res = await POST(createReq('POST', { isAutoPayReady: true }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.flags.isAutoPayReady).toBe(true);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ isAutoPayReady: true }),
      { merge: true }
    );
    expect(logAuditEvent).toHaveBeenCalledWith(
      'UPDATE_GLOBAL_FEATURE_FLAGS',
      expect.anything(),
      { isAutoPayReady: true }
    );
  });
});
