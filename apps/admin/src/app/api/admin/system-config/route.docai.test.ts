import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

const mockDocGet = vi.fn();
const mockDocSet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({ get: mockDocGet, set: mockDocSet })),
    })),
  },
}));

const regularAdminSession = {
  uid: 'admin_uid_123',
  email: 'admin@cobil.kr',
  role: 'admin',
  superAdmin: false,
  sessionToken: 'token123',
};

const superAdminSession = {
  ...regularAdminSession,
  uid: 'super_admin_123',
  email: 'super@cobil.kr',
  superAdmin: true,
};

const dummyTestKey = 'test-value-doc-ai-key-1234';

function createPostReq(body: Record<string, any>) {
  return new NextRequest('http://localhost:3000/api/admin/system-config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('system-config doc_ai_* route guard', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(regularAdminSession);
  });

  it('일반 관리자가 doc_ai_gemini_key 전송 시 403, set 0, 감사 0', async () => {
    const res = await POST(createPostReq({ docId: 'global_apis', doc_ai_gemini_key: dummyTestKey }));
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('AUTH_FORBIDDEN');
    expect(mockDocSet).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('일반 관리자가 clearFields 로 doc_ai 필드(단독/이전키/혼합) 지정 시 403, set 0', async () => {
    let res = await POST(createPostReq({ docId: 'global_apis', clearFields: ['doc_ai_gemini_key'] }));
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();

    res = await POST(createPostReq({ docId: 'global_apis', clearFields: ['doc_ai_gemini_key_prev'] }));
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();

    res = await POST(createPostReq({ docId: 'global_apis', clearFields: ['weather_key', 'doc_ai_gemini_key'] }));
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('최고관리자가 doc_ai 필드 clearFields 3종 전송 시 400 USE_DOC_AI_KEY_ROUTE, set 0, 감사 0', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession);

    let res = await POST(createPostReq({ docId: 'global_apis', clearFields: ['doc_ai_gemini_key'] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('USE_DOC_AI_KEY_ROUTE');

    res = await POST(createPostReq({ docId: 'global_apis', clearFields: ['doc_ai_gemini_key_prev'] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('USE_DOC_AI_KEY_ROUTE');

    res = await POST(createPostReq({ docId: 'global_apis', clearFields: ['weather_key', 'doc_ai_gemini_key'] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('USE_DOC_AI_KEY_ROUTE');

    expect(mockDocSet).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('최고관리자 혼합 payload(tracking_enabled + doc_ai_gemini_key) 시 400, set 0 (부분 저장 없음)', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession);

    const res = await POST(createPostReq({
      docId: 'global_apis',
      tracking_enabled: true,
      doc_ai_gemini_key: dummyTestKey,
    }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('USE_DOC_AI_KEY_ROUTE');
    expect(mockDocSet).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('doc_ai_gemini_key_prev 직접 쓰기 -> 일반 관리자 403, 최고관리자 400', async () => {
    let res = await POST(createPostReq({ docId: 'global_apis', doc_ai_gemini_key_prev: dummyTestKey }));
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();

    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession);
    res = await POST(createPostReq({ docId: 'global_apis', doc_ai_gemini_key_prev: dummyTestKey }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('USE_DOC_AI_KEY_ROUTE');
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('data 래퍼 {docId, data:{doc_ai_gemini_key:...}} 에도 동일하게 차단', async () => {
    let res = await POST(createPostReq({
      docId: 'global_apis',
      data: { doc_ai_gemini_key: dummyTestKey },
    }));
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();

    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession);
    res = await POST(createPostReq({
      docId: 'global_apis',
      data: { doc_ai_gemini_key: dummyTestKey },
    }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('USE_DOC_AI_KEY_ROUTE');
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('회귀: 일반 관리자 weather_enabled 저장은 200 및 set 1회', async () => {
    const res = await POST(createPostReq({ docId: 'global_apis', weather_enabled: true }));
    expect(res.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledTimes(1);
  });

  it('회귀: 일반 관리자 codef_env 수정 시 여전히 403 (CODEF 검사 유지)', async () => {
    const res = await POST(createPostReq({ docId: 'global_apis', codef_env: 'production' }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('CODEF');
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('GET 응답 마스킹: doc_ai 키 2종은 __masked:true 및 키 값 미노출', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        doc_ai_gemini_key: dummyTestKey,
        doc_ai_gemini_key_prev: dummyTestKey,
      }),
    });
    const res = await GET(new NextRequest('http://localhost:3000/api/admin/system-config?docId=global_apis'));
    expect(res.status).toBe(200);
    const body = await res.json();
    const str = JSON.stringify(body);
    expect(str).not.toContain(dummyTestKey);
    expect(body.doc_ai_gemini_key).toEqual({ __masked: true, hasValue: true });
    expect(body.doc_ai_gemini_key_prev).toEqual({ __masked: true, hasValue: true });
  });
});
