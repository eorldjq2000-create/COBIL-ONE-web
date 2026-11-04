import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  logAuditEvent: vi.fn(),
}));

const mockPricingGet = vi.fn();
const mockPricingSet = vi.fn();
const mockCountGet = vi.fn();
const mockPricingRef = {
  get: mockPricingGet,
  set: mockPricingSet,
};
const mockCountQuery = {
  where: vi.fn().mockReturnThis(),
  count: vi.fn().mockReturnValue({ get: mockCountGet }),
};

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => {
      if (name === 'SystemConfig') {
        return { doc: vi.fn(() => mockPricingRef) };
      }
      if (name === 'Companies') return mockCountQuery;
      return {};
    }),
  },
}));

const DEFAULT_ADMIN = {
  uid: 'superadmin_uid',
  email: 'super@cobil.kr',
  role: 'admin',
  sessionToken: 'token',
  superAdmin: true,
};

describe('POST /api/admin/pricing (increase warning)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(DEFAULT_ADMIN as any);
    mockPricingSet.mockResolvedValue({});
    mockCountGet.mockResolvedValue({ data: () => ({ count: 5 }) });
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/admin/pricing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('가격 인상 시 auto_pay_companies 반환', async () => {
    mockPricingGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ priceCore: 100000 }),
    });

    const res = await POST(createReq({ priceCore: 120000 }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.auto_pay_companies).toBe(5);
    expect(mockCountGet).toHaveBeenCalled();
  });

  it('할인율 감소 시 auto_pay_companies 반환', async () => {
    mockPricingGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ discountCore: 20 }),
    });

    const res = await POST(createReq({ discountCore: 10 }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.auto_pay_companies).toBe(5);
  });

  it('가격 인하 시 auto_pay_companies 없음', async () => {
    mockPricingGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ priceCore: 120000 }),
    });

    const res = await POST(createReq({ priceCore: 100000 }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.auto_pay_companies).toBeUndefined();
    expect(mockCountGet).not.toHaveBeenCalled();
  });

  it('기존 가격 없을 시 auto_pay_companies 없음(신규 설정)', async () => {
    mockPricingGet.mockResolvedValueOnce({ exists: false, data: () => ({}) });

    const res = await POST(createReq({ priceCore: 100000 }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.auto_pay_companies).toBeUndefined();
  });

  it('집계 실패해도 저장은 성공', async () => {
    mockPricingGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ priceCore: 100000 }),
    });
    mockCountGet.mockRejectedValueOnce(new Error('Quota exceeded'));

    const res = await POST(createReq({ priceCore: 120000 }));
    expect(res.status).toBe(200);
    expect(mockPricingSet).toHaveBeenCalled();
  });
});
