import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { DEFAULT_BILLING_POLICY } from '@/lib/billing/billingPolicy';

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
const mockPolicyDoc = vi.fn(() => ({
  set: mockDocSet,
  get: mockDocGet,
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => {
      if (name === 'SystemConfig') return { doc: mockPolicyDoc };
      return {};
    }),
  },
}));

describe('Admin Billing Policy API (GET/POST /api/admin/billing-policy)', () => {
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
    new NextRequest('http://localhost:3000/api/admin/billing-policy', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  it('GET: 인증 실패 시 401', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING: token required'));
    const res = await GET(createReq('GET'));
    expect(res.status).toBe(401);
  });

  it('GET: 문서 부재 시 기본 정책 반환', async () => {
    const res = await GET(createReq('GET'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.policy).toEqual(DEFAULT_BILLING_POLICY);
  });

  it('GET: 저장된 문서 있을 때 반환', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        renewal_lead_days: 2,
        renewal_max_attempts: 4,
        pre_notice_days: 10,
        sla_tiers: [{ hours: 5, days: 2 }],
      }),
    });
    const res = await GET(createReq('GET'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.policy.renewal_lead_days).toBe(2);
    expect(data.policy.sla_tiers).toEqual([{ hours: 5, days: 2 }]);
  });

  it('POST: 인증 실패 시 401 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING: token required'));
    const res = await POST(createReq('POST', DEFAULT_BILLING_POLICY));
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
    const res = await POST(createReq('POST', DEFAULT_BILLING_POLICY));
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('POST: 범위 밖 데이터 -> 400 & 쓰기 0회', async () => {
    const res = await POST(
      createReq('POST', {
        ...DEFAULT_BILLING_POLICY,
        renewal_lead_days: 99,
      })
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('INVALID_REQUEST');
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('POST: 빈 sla_tiers -> 400 & 쓰기 0회', async () => {
    const res = await POST(
      createReq('POST', {
        ...DEFAULT_BILLING_POLICY,
        sla_tiers: [],
      })
    );
    expect(res.status).toBe(400);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('POST: 정상 데이터 -> 200 & merge 저장 & logAuditEvent 호출', async () => {
    const payload = {
      renewal_lead_days: 2,
      renewal_max_attempts: 4,
      pre_notice_days: 10,
      sla_tiers: [
        { hours: 4, days: 2 },
        { hours: 14, days: 4 },
      ],
    };
    const res = await POST(createReq('POST', payload));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining(payload),
      { merge: true }
    );
    expect(logAuditEvent).toHaveBeenCalledWith('UPDATE_BILLING_POLICY', expect.anything(), payload);
  });
});
