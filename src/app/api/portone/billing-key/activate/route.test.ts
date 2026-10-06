import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  activateAutoPay: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/billing/autoPayActivate', () => ({
  activateAutoPay: mocks.activateAutoPay,
}));

import { POST } from './route';

const makeReq = (body: object, headers: Record<string, string> = {}) =>
  new NextRequest('http://localhost:3000/api/portone/billing-key/activate', {
    method: 'POST',
    body: JSON.stringify(body),
    headers,
  });

describe('POST /api/portone/billing-key/activate route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      user: { uid: 'user-1' },
      userData: { company_code: 'COMP_1', role: 'master' },
      status: 200,
    });
    mocks.activateAutoPay.mockResolvedValue({
      status: 200,
      data: { success: true, next_charge_on: '2026-11-01' },
    });
  });

  it('인증 실패 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await POST(makeReq({ paymentId: 'p1', billingKey: 'b1', consent: { version: '2026-10-06' } }));
    expect(res.status).toBe(401);
    expect(mocks.activateAutoPay).not.toHaveBeenCalled();
  });

  it('필수 파라미터 누락 시 400 반환', async () => {
    const res = await POST(makeReq({ paymentId: 'p1' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('MISSING_PARAMS');
    expect(mocks.activateAutoPay).not.toHaveBeenCalled();
  });

  it('정상 호출 시 activateAutoPay 호출 및 결과 반환', async () => {
    const res = await POST(
      makeReq(
        { paymentId: 'p1', billingKey: 'b1', consent: { version: '2026-10-06' } },
        { 'x-forwarded-for': '1.2.3.4', 'user-agent': 'test-agent' }
      )
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mocks.activateAutoPay).toHaveBeenCalledWith(
      expect.objectContaining({
        uid: 'user-1',
        company_code: 'COMP_1',
        paymentId: 'p1',
        billingKey: 'b1',
        consent: { version: '2026-10-06' },
        ip: '1.2.3.4',
        ua: 'test-agent',
      })
    );
  });

  it('서비스 실패 시 해당 status 반환', async () => {
    mocks.activateAutoPay.mockResolvedValue({
      status: 503,
      error: 'SERVICE_UNAVAILABLE',
      message: '자동결제 기능 준비 중',
    });
    const res = await POST(makeReq({ paymentId: 'p1', billingKey: 'b1', consent: { version: '2026-10-06' } }));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toBe('SERVICE_UNAVAILABLE');
  });
});
