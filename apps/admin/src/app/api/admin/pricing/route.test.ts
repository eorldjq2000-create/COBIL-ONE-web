import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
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
const mockPricingDoc = vi.fn(() => ({
  set: mockDocSet,
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => {
      if (name === 'SystemConfig') return { doc: mockPricingDoc };
      return {};
    }),
  },
}));

describe('Admin Pricing API (POST /api/admin/pricing)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDocSet.mockResolvedValue({});
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'superadmin_uid',
      email: 'super@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
    });
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/admin/pricing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('1. 인증 실패 시 401 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING: token required'));
    const res = await POST(createReq({ priceCore: 10000 }));
    expect(res.status).toBe(401);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('2. superAdmin 아님 -> 403 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'normal_admin_uid',
      email: 'normal@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: false,
    });

    const res = await POST(createReq({ priceCore: 10000 }));
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('AUTH_FORBIDDEN');
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('3. 가격 음수(-100) -> 400 & 쓰기 0회', async () => {
    const res = await POST(createReq({ priceCore: -100 }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('cannot be negative');
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('4. 할인율 초과(101) -> 400 & 쓰기 0회', async () => {
    const res = await POST(createReq({ discountCore: 101 }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('must be between 0 and 100');
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('5. 허용되지 않은 필드 -> 400 & 쓰기 0회', async () => {
    const res = await POST(createReq({ unknownKey: 50 }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('Unknown field');
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('6. 정상 요금 및 할인 데이터 -> 200 & merge 저장 & logAuditEvent 호출', async () => {
    const validPayload = {
      priceCore: 10000,
      discountCore: 10,
      priceScm: 20000,
      discountScm: 15,
      pricePerToken: 1.5,
      discountToken1k: 10,
    };
    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining(validPayload),
      { merge: true }
    );
    expect(logAuditEvent).toHaveBeenCalledWith('UPDATE_PRICING', expect.anything(), validPayload);
  });
});
