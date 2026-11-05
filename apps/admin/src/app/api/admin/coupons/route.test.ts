import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { PATCH } from './[code]/route';

const mockDbStore = new Map<string, any>();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: (col: string) => ({
      doc: (id: string) => {
        const path = `${col}/${id}`;
        return {
          id,
          path,
          get: async () => ({
            exists: mockDbStore.has(path),
            id,
            data: () => mockDbStore.get(path),
          }),
          set: async (data: any) => mockDbStore.set(path, data),
          update: async (data: any) => mockDbStore.set(path, { ...(mockDbStore.get(path) || {}), ...data }),
        };
      },
      orderBy: () => ({
        where: () => ({
          limit: () => ({
            get: async () => ({ docs: Array.from(mockDbStore.values()).map((d) => ({ id: d.code, data: () => d })) }),
          }),
        }),
        limit: () => ({
          get: async () => ({ docs: Array.from(mockDbStore.values()).map((d) => ({ id: d.code, data: () => d })) }),
        }),
      }),
    }),
  },
}));

const mockAudit = vi.fn().mockResolvedValue(true);
const mockVerify = vi.fn();
const mockRateLimit = vi.fn().mockResolvedValue({ success: true });

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: async (req: any) => mockVerify(req),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: (...args: any[]) => mockAudit(...args),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: (...args: any[]) => mockRateLimit(...args),
}));

describe('Admin Coupons API', () => {
  beforeEach(() => {
    mockDbStore.clear();
    mockAudit.mockClear();
    mockVerify.mockResolvedValue({ uid: 'admin_1', email: 'admin@cobil.io', role: 'admin', superAdmin: true });
    mockRateLimit.mockResolvedValue({ success: true });
  });

  it('GET /api/admin/coupons: 쿠폰 목록 조회 성공', async () => {
    mockDbStore.set('Coupons/PROMO10', { code: 'PROMO10', active: true, value: 10 });
    const req = new NextRequest('http://localhost:3000/api/admin/coupons');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.coupons.length).toBe(1);
  });

  it('POST /api/admin/coupons: 레이트리밋 초과 시 429 반환', async () => {
    mockRateLimit.mockResolvedValueOnce({ success: false });
    const req = new NextRequest('http://localhost:3000/api/admin/coupons', {
      method: 'POST',
      body: JSON.stringify({ code: 'RATE10' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(429);
  });

  it('POST /api/admin/coupons: 유효성 검증 실패(비율 > 100) -> 400', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/coupons', {
      method: 'POST',
      body: JSON.stringify({
        code: 'INVALID120',
        type: 'PERCENT',
        value: 120,
        applies: 'FIRST',
        max_redemptions: 10,
        starts_at: '2026-01-01T00:00:00Z',
        ends_at: '2026-12-31T23:59:59Z',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('POST /api/admin/coupons: 정상 생성 -> 201 및 감사로그 호출', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/coupons', {
      method: 'POST',
      body: JSON.stringify({
        code: 'NEWYEAR2026',
        type: 'PERCENT',
        value: 20,
        applies: 'FIRST',
        max_redemptions: 100,
        per_company_limit: 1,
        starts_at: '2026-01-01T00:00:00Z',
        ends_at: '2026-12-31T23:59:59Z',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    const doc = mockDbStore.get('Coupons/NEWYEAR2026');
    expect(doc).toBeDefined();
    expect(doc.active).toBe(true);
    expect(mockAudit).toHaveBeenCalledWith(
      'CREATE_COUPON',
      expect.objectContaining({ email: 'admin@cobil.io' }),
      expect.objectContaining({ code: 'NEWYEAR2026' })
    );
  });

  it('PATCH /api/admin/coupons/[code]: 쿠폰 비활성화 성공 및 감사로그 기록', async () => {
    mockDbStore.set('Coupons/ACTIVE1', { code: 'ACTIVE1', active: true });
    const req = new NextRequest('http://localhost:3000/api/admin/coupons/ACTIVE1', {
      method: 'PATCH',
      body: JSON.stringify({ active: false }),
    });
    const res = await PATCH(req, { params: { code: 'ACTIVE1' } });
    expect(res.status).toBe(200);
    const doc = mockDbStore.get('Coupons/ACTIVE1');
    expect(doc.active).toBe(false);
    expect(mockAudit).toHaveBeenCalledWith(
      'UPDATE_COUPON',
      expect.objectContaining({ email: 'admin@cobil.io' }),
      expect.objectContaining({ code: 'ACTIVE1', active: false })
    );
  });
});
