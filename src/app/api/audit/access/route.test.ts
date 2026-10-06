import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkRateLimit: vi.fn(),
  recordClientEvent: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

vi.mock('@/lib/audit/accessLog', () => ({
  recordClientEvent: mocks.recordClientEvent,
}));

import { POST } from './route';

describe('POST /api/audit/access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_beacon',
      userData: { uid: 'u_beacon', company_code: 'COMP_BEACON' },
    });
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.recordClientEvent.mockResolvedValue(undefined);
  });

  const makeReq = (body: any, headers?: Record<string, string>) =>
    new NextRequest('http://localhost:3000/api/audit/access', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(body),
    });

  it('비인증 시 401 및 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(makeReq({ kind: 'VIEW', screen: 'hr.staff' }));
    expect(res.status).toBe(401);
    expect(mocks.recordClientEvent).not.toHaveBeenCalled();
  });

  it('속도 초과 시 429 및 쓰기 0', async () => {
    mocks.checkRateLimit.mockResolvedValue({ success: false });
    const res = await POST(makeReq({ kind: 'VIEW', screen: 'hr.staff' }));
    expect(res.status).toBe(429);
    expect(mocks.recordClientEvent).not.toHaveBeenCalled();
  });

  it('유효성 검증 실패 (목록 밖 screen, count 음수, ids 51개) 시 400 및 쓰기 0', async () => {
    let res = await POST(makeReq({ kind: 'VIEW', screen: 'unknown.screen' }));
    expect(res.status).toBe(400);

    res = await POST(makeReq({ kind: 'VIEW', screen: 'hr.staff', count: -1 }));
    expect(res.status).toBe(400);

    const ids51 = Array.from({ length: 51 }, (_, i) => `id_${i}`);
    res = await POST(makeReq({ kind: 'VIEW', screen: 'hr.staff', ids: ids51 }));
    expect(res.status).toBe(400);

    expect(mocks.recordClientEvent).not.toHaveBeenCalled();
  });

  it('kind 와 screen 계열 불일치 시 400 및 쓰기 0', async () => {
    const res = await POST(makeReq({ kind: 'VIEW', screen: 'dl.staff' }));
    expect(res.status).toBe(400);
    expect(mocks.recordClientEvent).not.toHaveBeenCalled();
  });

  it('정상 호출 시 204 반환, recordClientEvent 1회 호출, IP는 x-forwarded-for 추출', async () => {
    const req = makeReq(
      { kind: 'VIEW', screen: 'hr.staff', ids: ['target1'], count: 1, q: 'search=kim', ip: 'spoofed-ip' },
      { 'x-forwarded-for': '198.51.100.42, 10.0.0.1' }
    );
    const res = await POST(req);
    expect(res.status).toBe(204);
    expect(mocks.recordClientEvent).toHaveBeenCalledTimes(1);
    expect(mocks.recordClientEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        company_code: 'COMP_BEACON',
        uid: 'u_beacon',
        kind: 'VIEW',
        screen: 'hr.staff',
        ids: ['target1'],
        count: 1,
        q: 'search=kim',
        ip: '198.51.100.42', // spoofed-ip body ignored!
      })
    );
  });

  it('Firestore 실패 시 500 반환', async () => {
    mocks.recordClientEvent.mockRejectedValue(new Error('Firestore unavailable'));
    const req = makeReq({ kind: 'VIEW', screen: 'hr.staff' });
    const res = await POST(req);
    expect(res.status).toBe(500);
  });
});
