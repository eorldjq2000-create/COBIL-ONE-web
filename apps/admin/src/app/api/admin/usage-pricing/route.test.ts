import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { clampUsagePricing } from '@/lib/usage/usagePricingLimits';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  logAuditEvent: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true, remaining: 19 }),
}));

const mockDocSet = vi.fn();
const mockDocGet = vi.fn();
const mockUsagePricingDoc = vi.fn(() => ({ set: mockDocSet, get: mockDocGet }));
const mockPricingDocSet = vi.fn();
const mockPricingDoc = vi.fn(() => ({ set: mockPricingDocSet }));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => {
      if (name === 'SystemConfig') {
        return {
          doc: vi.fn((docId: string) => {
            if (docId === 'UsagePricing') return mockUsagePricingDoc();
            if (docId === 'Pricing') return mockPricingDoc();
            return {};
          }),
        };
      }
      return {};
    }),
  },
}));

describe('Admin Usage Pricing API (GET/POST /api/admin/usage-pricing)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDocSet.mockResolvedValue({});
    mockPricingDocSet.mockResolvedValue({});
    mockDocGet.mockResolvedValue({ exists: false, data: () => ({}) });
    vi.mocked(checkRateLimit).mockResolvedValue({ success: true, limit: 20, remaining: 19, reset: 0 });
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'superadmin_uid',
      email: 'super@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
    });
  });

  const createReq = (method: string, body?: any) =>
    new NextRequest('http://localhost:3000/api/admin/usage-pricing', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  it('GET: 인증 실패 시 401', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING: token required'));
    const res = await GET(createReq('GET'));
    expect(res.status).toBe(401);
  });

  it('GET: 문서 부재 시 기본값 반환 (200)', async () => {
    const res = await GET(createReq('GET'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.pricing).toEqual(clampUsagePricing(null));
  });

  it('GET: 저장된 문서 있을 때 클램프하여 반환', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ doc_ai: { charging_enabled: true, included_per_month: 400, coins_per_extra: 2 } }),
    });
    const res = await GET(createReq('GET'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.pricing.doc_ai.charging_enabled).toBe(true);
    expect(data.pricing.doc_ai.included_per_month).toBe(400);
  });

  it('POST: 일반 관리자(superAdmin: false) 시 403 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: false,
    });
    const res = await POST(createReq('POST', { doc_ai: { charging_enabled: false } }));
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('POST: 속도 제한 초과 시 429 & 쓰기 0회', async () => {
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ success: false, limit: 20, remaining: 0, reset: 60 });
    const res = await POST(createReq('POST', { doc_ai: { charging_enabled: false } }));
    expect(res.status).toBe(429);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('POST: 모르는 키/필드 -> 400 & 쓰기 0회', async () => {
    const res = await POST(createReq('POST', { unknown_feature: { some: 1 } }));
    expect(res.status).toBe(400);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('POST: 범위 밖 숫자 -> 400 & 쓰기 0회', async () => {
    const res = await POST(createReq('POST', { doc_ai: { coins_per_extra: 9999 } }));
    expect(res.status).toBe(400);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('POST: charging_enabled: true인데 숫자 필드 비었거나 무효 -> 400 & 쓰기 0회', async () => {
    const res = await POST(createReq('POST', { waybill_issue: { charging_enabled: true } }));
    expect(res.status).toBe(400);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('POST: 정상 저장 -> merge로 SystemConfig/UsagePricing에 쓰고 Pricing 문서는 건드리지 않음', async () => {
    const payload = {
      doc_ai: { charging_enabled: true, included_per_month: 500, coins_per_extra: 2 },
    };
    const res = await POST(createReq('POST', payload));
    expect(res.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({
        doc_ai: payload.doc_ai,
        updated_by: 'super@cobil.kr',
      }),
      { merge: true }
    );
    expect(mockPricingDocSet).not.toHaveBeenCalled();
  });

  it('POST: logAuditEvent 감사 로그에 값 없이 기능 및 필드 이름만 남김', async () => {
    const payload = {
      doc_ai: { charging_enabled: true, included_per_month: 500, coins_per_extra: 2 },
    };
    await POST(createReq('POST', payload));
    expect(logAuditEvent).toHaveBeenCalledWith(
      'UPDATE_USAGE_PRICING',
      expect.anything(),
      {
        features: ['doc_ai'],
        fields: {
          doc_ai: ['charging_enabled', 'included_per_month', 'coins_per_extra'],
        },
      }
    );
  });
});
