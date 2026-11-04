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

describe('Admin Seat Pricing API (POST /api/admin/pricing)', () => {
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

  const createReq = (body: unknown) =>
    new NextRequest('http://localhost:3000/api/admin/pricing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('1. seatIncludedSales=7 저장', async () => {
    const res = await POST(createReq({ seatIncludedSales: 7 }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ seatIncludedSales: 7 }),
      { merge: true }
    );
  });

  it('2. 5.5 -> 400 & 쓰기 0회', async () => {
    const res = await POST(createReq({ seatIncludedSales: 5.5 }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('must be an integer');
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('3. -1 -> 400 & 쓰기 0회', async () => {
    const res = await POST(createReq({ seatIncludedSales: -1 }));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('between 0 and 1000');
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('4. seatPriceHr=3000 저장', async () => {
    const res = await POST(createReq({ seatPriceHr: 3000 }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ seatPriceHr: 3000 }),
      { merge: true }
    );
  });

  it('5. priceQms 저장', async () => {
    const res = await POST(createReq({ priceQms: 25000, discountQms: 10 }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ priceQms: 25000, discountQms: 10 }),
      { merge: true }
    );
  });

  it('6. superAdmin 아님 403 + 쓰기 0', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'normal_admin_uid',
      email: 'normal@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: false,
    });

    const res = await POST(createReq({ seatIncludedSales: 7 }));
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('AUTH_FORBIDDEN');
    expect(mockDocSet).not.toHaveBeenCalled();
  });
});
