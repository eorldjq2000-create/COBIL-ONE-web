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

describe('Admin Company AI Policy API (/api/admin/companies/[code]/ai-policy)', () => {
  let mockCompanyDoc: any;
  let mockSettingsDoc: any;
  let mockAiUsageCol: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.verifyAdmin.mockResolvedValue({
      uid: 'admin-1',
      email: 'admin@cobil.kr',
      superAdmin: true,
    });

    mockSettingsDoc = {
      exists: true,
      data: () => ({
        daily_token_cap_per_user: 2000,
        allowed_models: ['gemini-2.5-flash'],
        max_input_chars: 5000,
      }),
      set: vi.fn().mockResolvedValue(undefined),
    };

    mockCompanyDoc = {
      exists: true,
      collection: vi.fn((sub: string) => {
        if (sub === 'Settings') {
          return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue(mockSettingsDoc), set: mockSettingsDoc.set }) };
        }
        return { doc: vi.fn() };
      }),
    };

    mockAiUsageCol = {
      where: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({
        docs: [{ data: () => ({ tokens: 150 }) }],
      }),
    };

    mocks.adminDb.collection.mockImplementation((col: string) => {
      if (col === 'Companies') {
        return {
          doc: vi.fn((code: string) => {
            if (code === 'NOT_FOUND') return { get: vi.fn().mockResolvedValue({ exists: false }) };
            return {
              get: vi.fn().mockResolvedValue(mockCompanyDoc),
              collection: mockCompanyDoc.collection,
            };
          }),
        };
      }
      if (col === 'AiUsage') return mockAiUsageCol;
      return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: false }) }) };
    });
  });

  it('GET: 회사 AI 정책 및 오늘 사용량 정상 반환', async () => {
    const req = new NextRequest('http://localhost/api/admin/companies/COMP_A/ai-policy');
    const res = await GET(req, { params: Promise.resolve({ code: 'COMP_A' }) });
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.policy.daily_token_cap_per_user).toBe(2000);
    expect(data.today_usage).toBe(150);
  });

  it('GET: 회사 미존재 시 404 반환', async () => {
    const req = new NextRequest('http://localhost/api/admin/companies/NOT_FOUND/ai-policy');
    const res = await GET(req, { params: Promise.resolve({ code: 'NOT_FOUND' }) });
    expect(res.status).toBe(404);
  });

  it('GET: 유효하지 않은 회사 코드 시 400 반환', async () => {
    const req = new NextRequest('http://localhost/api/admin/companies/INVALID!@#/ai-policy');
    const res = await GET(req, { params: Promise.resolve({ code: 'INVALID!@#' }) });
    expect(res.status).toBe(400);
  });

  it('PUT: 유효한 정책 업데이트 시 저장 및 감사로그 기록', async () => {
    const payload = {
      daily_token_cap_per_user: 3000,
      allowed_models: ['gemini-2.5-flash', 'gemini-2.5-pro'],
      max_input_chars: 10000,
      monthly_company_cap: 50000,
    };

    const req = new NextRequest('http://localhost/api/admin/companies/COMP_A/ai-policy', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const res = await PUT(req, { params: Promise.resolve({ code: 'COMP_A' }) });
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.policy.daily_token_cap_per_user).toBe(3000);
    expect(mockSettingsDoc.set).toHaveBeenCalledTimes(1);
    expect(mocks.logAuditEvent).toHaveBeenCalledWith(
      'UPDATE_COMPANY_AI_POLICY',
      expect.anything(),
      expect.objectContaining({ targetId: 'COMP_A', daily_token_cap_per_user: 3000 })
    );
  });

  it('PUT: 필드 유효성 실패(음수 토큰 등) 시 400 반환', async () => {
    const req = new NextRequest('http://localhost/api/admin/companies/COMP_A/ai-policy', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ daily_token_cap_per_user: -10 }),
    });

    const res = await PUT(req, { params: Promise.resolve({ code: 'COMP_A' }) });
    expect(res.status).toBe(400);
    expect(mockSettingsDoc.set).not.toHaveBeenCalled();
  });

  it('PUT: 레이트리밋 초과 시 429 반환', async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ success: false });

    const req = new NextRequest('http://localhost/api/admin/companies/COMP_A/ai-policy', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        daily_token_cap_per_user: 1000,
        allowed_models: ['gemini-2.5-flash'],
        max_input_chars: 8000,
      }),
    });

    const res = await PUT(req, { params: Promise.resolve({ code: 'COMP_A' }) });
    expect(res.status).toBe(429);
  });
});
