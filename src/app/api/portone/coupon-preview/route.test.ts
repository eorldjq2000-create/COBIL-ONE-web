import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const mockDbStore = new Map<string, any>();
const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkRateLimit: vi.fn(),
}));

function makeQueryMock() {
  const q: any = {
    where: () => q,
    limit: () => q,
    orderBy: () => q,
    get: async () => ({ docs: [], empty: true }),
  };
  return q;
}

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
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
        };
      },
      where: () => makeQueryMock(),
    }),
  }),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

describe('POST /api/portone/coupon-preview', () => {
  beforeEach(() => {
    mockDbStore.clear();
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_1',
      userData: { company_code: 'COMP_1', role: 'master' },
    });
    mocks.checkRateLimit.mockResolvedValue({ success: true, remaining: 9, limit: 10, reset: 0 });

    mockDbStore.set('SystemConfig/Pricing', {
      priceCore: 30000,
      discountCore: 0,
      priceSeatCore: 5000,
    });
    mockDbStore.set('Coupons/WELCOME20', {
      code: 'WELCOME20',
      type: 'PERCENT',
      value: 20,
      active: true,
      max_redemptions: 50,
      redemption_count: 0,
      per_company_limit: 1,
      starts_at: '2026-01-01T00:00:00Z',
      ends_at: '2026-12-31T23:59:59Z',
    });
    mockDbStore.set('Coupons/EXPIRED10', {
      code: 'EXPIRED10',
      type: 'PERCENT',
      value: 10,
      active: true,
      max_redemptions: 50,
      redemption_count: 0,
      per_company_limit: 1,
      starts_at: '2025-01-01T00:00:00Z',
      ends_at: '2025-12-31T23:59:59Z',
    });
  });

  it('유효한 쿠폰: 20% 할인 금액 미리보기 성공', async () => {
    const req = new NextRequest('http://localhost:3000/api/portone/coupon-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        coupon_code: 'WELCOME20',
        selectedModules: { core: true },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.coupon_code).toBe('WELCOME20');
    expect(json.discount_amount).toBe(6000);
    expect(json.final_amount).toBe(24000);
  });

  it('쿠폰 코드 미입력 시 400 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/portone/coupon-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('COUPON_CODE_REQUIRED');
  });

  it('결제 비권한자(staff) 호출 시 403 반환', async () => {
    mocks.verifyUser.mockResolvedValueOnce({
      uid: 'user_staff',
      userData: { company_code: 'COMP_1', role: 'staff' },
    });
    const req = new NextRequest('http://localhost:3000/api/portone/coupon-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ coupon_code: 'WELCOME20' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('FORBIDDEN');
  });

  it('레이트리밋 초과 시 429 반환', async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ success: false, remaining: 0, limit: 10, reset: 1000 });
    const req = new NextRequest('http://localhost:3000/api/portone/coupon-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ coupon_code: 'WELCOME20' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(429);
  });

  it('없는 쿠폰과 만료된 쿠폰의 에러 응답(상태코드, 에러코드, 메시지)이 완벽히 동일', async () => {
    const reqNotFound = new NextRequest('http://localhost:3000/api/portone/coupon-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ coupon_code: 'NON_EXISTENT_CODE_XYZ' }),
    });
    const resNotFound = await POST(reqNotFound);
    expect(resNotFound.status).toBe(400);
    const jsonNotFound = await resNotFound.json();

    const reqExpired = new NextRequest('http://localhost:3000/api/portone/coupon-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ coupon_code: 'EXPIRED10' }),
    });
    const resExpired = await POST(reqExpired);
    expect(resExpired.status).toBe(400);
    const jsonExpired = await resExpired.json();

    expect(jsonNotFound).toEqual(jsonExpired);
    expect(jsonNotFound.error).toBe('COUPON_INVALID');
  });

  it('core+finance+은행2, 비범위 20% 에서 preview 할인 = 실제 할인 = 10,800', async () => {
    mockDbStore.set('SystemConfig/Pricing', {
      priceCore: 10000,
      priceFinance: 30000,
      addon_bank_monthly_per_account: 7000,
    });
    const req = new NextRequest('http://localhost:3000/api/portone/coupon-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        coupon_code: 'WELCOME20',
        selectedModules: { core: true, finance: true, addon_bank: 2 },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.discount_amount).toBe(10800);
  });
});
