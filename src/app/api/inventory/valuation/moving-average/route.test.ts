import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  checkCompanyModules: vi.fn(),
  adminDb: {
    collection: vi.fn(),
  },
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: mocks.adminDb,
}));

vi.mock('@/lib/subscription/apiModuleGate', () => ({
  checkCompanyModules: mocks.checkCompanyModules,
}));

import { POST } from './route';

describe('/api/inventory/valuation/moving-average MFA & Auth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
  });

  it('OTP 등록 사용자 + claim 없음 → 401 MFA_REQUIRED', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      error: 'MFA_REQUIRED',
      status: 401,
    });

    const req = new NextRequest('http://localhost:3000/api/inventory/valuation/moving-average', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({
        action: 'INBOUND',
        payload: {
          item_id: 'ITEM-1',
          current_quantity: 10,
          current_moving_average_cost: 1000,
          inbound_quantity: 5,
          inbound_unit_cost: 1300,
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('MFA_REQUIRED');
  });

  it('OTP 등록 사용자 + claim 일치 → 200 정상 이동평균 계산', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user-1',
      decoded: { auth_time: 1000, mfa_auth_time: 1000 },
      userData: { company_code: 'COMP-1' },
      status: 200,
    });

    const req = new NextRequest('http://localhost:3000/api/inventory/valuation/moving-average', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({
        action: 'INBOUND',
        payload: {
          item_id: 'ITEM-1',
          current_quantity: 10,
          current_moving_average_cost: 1000,
          inbound_quantity: 5,
          inbound_unit_cost: 1300,
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.result.moving_average_cost).toBe(1100);
    expect(body.result.total_valuation_amount).toBe(16500);
  });

  it('OTP 미등록 사용자 → 200 정상 계산', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user-1',
      decoded: { auth_time: 1000 },
      userData: { company_code: 'COMP-1' },
      status: 200,
    });

    const req = new NextRequest('http://localhost:3000/api/inventory/valuation/moving-average', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({
        action: 'OUTBOUND',
        payload: {
          item_id: 'ITEM-1',
          current_quantity: 15,
          current_moving_average_cost: 1100,
          outbound_quantity: 3,
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.result.cogs_amount).toBe(3300);
    expect(body.result.remaining_quantity).toBe(12);
  });

  it('구독 미보유(checkCompanyModules=false) → 403 MODULE_NOT_SUBSCRIBED 및 DB 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user-1',
      decoded: { auth_time: 1000 },
      userData: { company_code: 'COMP-1' },
      status: 200,
    });
    mocks.checkCompanyModules.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/inventory/valuation/moving-average', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({
        action: 'INBOUND',
        payload: {
          item_id: 'ITEM-1',
          current_quantity: 10,
          current_moving_average_cost: 1000,
          inbound_quantity: 5,
          inbound_unit_cost: 1300,
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('MODULE_NOT_SUBSCRIBED');
    expect(mocks.adminDb.collection).toHaveBeenCalledTimes(0);
  });
});

