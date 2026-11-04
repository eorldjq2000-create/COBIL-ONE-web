import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PUT } from './route';

const mocks = vi.hoisted(() => ({
  verifyAdmin: vi.fn(),
  checkRateLimit: vi.fn(),
  logAuditEvent: vi.fn(),
  adminDb: {
    collection: vi.fn(),
  },
}));

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: mocks.verifyAdmin,
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: mocks.logAuditEvent,
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: mocks.adminDb,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
}));

describe('Admin AI Policy Defaults API (/api/admin/ai-policy-defaults)', () => {
  let mockDefaultDoc: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.verifyAdmin.mockResolvedValue({
      uid: 'super-admin-1',
      email: 'boss@cobil.kr',
      superAdmin: true,
    });

    mockDefaultDoc = {
      exists: true,
      data: () => ({
        daily_token_cap_per_user: 1500,
        allowed_models: ['gemini-2.5-flash'],
        max_input_chars: 9000,
      }),
      set: vi.fn().mockResolvedValue(undefined),
    };

    mocks.adminDb.collection.mockImplementation((col: string) => {
      if (col === 'SystemConfig') {
        return {
          doc: vi.fn((id: string) => {
            if (id === 'AiPolicyDefaults') {
              return {
                get: vi.fn().mockResolvedValue(mockDefaultDoc),
                set: mockDefaultDoc.set,
              };
            }
            return { get: vi.fn().mockResolvedValue({ exists: false }) };
          }),
        };
      }
      return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: false }) }) };
    });
  });

  it('GET: 전역 AI 정책 기본값 반환', async () => {
    const req = new NextRequest('http://localhost/api/admin/ai-policy-defaults');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.defaults.daily_token_cap_per_user).toBe(1500);
  });

  it('GET: 문서 부재 시 하드코딩 기본값 반환', async () => {
    mockDefaultDoc.exists = false;

    const req = new NextRequest('http://localhost/api/admin/ai-policy-defaults');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.defaults.daily_token_cap_per_user).toBe(1000);
  });

  it('PUT: 일반 관리자 호출 시 403 거부', async () => {
    mocks.verifyAdmin.mockResolvedValueOnce({
      uid: 'regular-admin',
      email: 'reg@cobil.kr',
      superAdmin: false,
    });

    const req = new NextRequest('http://localhost/api/admin/ai-policy-defaults', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        daily_token_cap_per_user: 2000,
        allowed_models: ['gemini-2.5-flash'],
        max_input_chars: 8000,
      }),
    });

    const res = await PUT(req);
    expect(res.status).toBe(403);
  });

  it('PUT: 최고관리자 수정 성공 및 감사로그 기록', async () => {
    const payload = {
      daily_token_cap_per_user: 2500,
      allowed_models: ['gemini-2.5-flash', 'gemini-2.5-pro'],
      max_input_chars: 12000,
      monthly_company_cap: 100000,
    };

    const req = new NextRequest('http://localhost/api/admin/ai-policy-defaults', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const res = await PUT(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockDefaultDoc.set).toHaveBeenCalledTimes(1);
    expect(mocks.logAuditEvent).toHaveBeenCalledWith(
      'UPDATE_AI_POLICY_DEFAULTS',
      expect.anything(),
      expect.objectContaining({ targetId: 'AiPolicyDefaults', daily_token_cap_per_user: 2500 })
    );
  });

  it('PUT: 유효하지 않은 모델 배열 시 400 반환', async () => {
    const req = new NextRequest('http://localhost/api/admin/ai-policy-defaults', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        daily_token_cap_per_user: 1000,
        allowed_models: [], // 최소 1개 필요
        max_input_chars: 8000,
      }),
    });

    const res = await PUT(req);
    expect(res.status).toBe(400);
  });

  it('PUT: 레이트리밋 초과 시 429 반환', async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ success: false });

    const req = new NextRequest('http://localhost/api/admin/ai-policy-defaults', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        daily_token_cap_per_user: 1000,
        allowed_models: ['gemini-2.5-flash'],
        max_input_chars: 8000,
      }),
    });

    const res = await PUT(req);
    expect(res.status).toBe(429);
  });
});
