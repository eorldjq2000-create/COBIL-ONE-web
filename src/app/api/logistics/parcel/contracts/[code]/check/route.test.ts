import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkParcelRequestLimit: vi.fn(),
  checkContractApproval: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => ({})) }));
vi.mock('@/lib/logistics/parcelRateLimit', () => ({
  checkParcelRequestLimit: mocks.checkParcelRequestLimit,
}));
vi.mock('@/services/logistics/carrierContractCheck', () => ({
  checkContractApproval: mocks.checkContractApproval,
}));

import { POST } from './route';

describe('Contract Check API Route ([code]/check)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_admin',
      userData: {
        company_code: 'COMP_A',
        role: 'admin',
      },
    });
    mocks.checkParcelRequestLimit.mockResolvedValue({ ok: true });
    mocks.checkContractApproval.mockResolvedValue({
      status: 200,
      body: {
        approval: 'APPROVED',
        approval_message: '정상 승인',
        mode: 'mock',
      },
    });
  });

  const checkReq = (code: string) =>
    new NextRequest(`http://localhost/api/logistics/parcel/contracts/${code}/check`, {
      method: 'POST',
    });

  it('허용되지 않은 택배사 코드 요청 시 404 CARRIER_NOT_FOUND', async () => {
    const res = await POST(checkReq('INVALID_CARRIER'), {
      params: Promise.resolve({ code: 'INVALID_CARRIER' }),
    });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('CARRIER_NOT_FOUND');
    expect(mocks.checkContractApproval).not.toHaveBeenCalled();
  });

  it('미인증 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'UNAUTHORIZED' });
    const res = await POST(checkReq('CJ'), {
      params: Promise.resolve({ code: 'CJ' }),
    });
    expect(res.status).toBe(401);
    expect(mocks.checkContractApproval).not.toHaveBeenCalled();
  });

  it('권한 없음 시 403 CONTRACT_FORBIDDEN (쓰기 0, 업체 호출 0)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff_1',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    const res = await POST(checkReq('CJ'), {
      params: Promise.resolve({ code: 'CJ' }),
    });
    expect(res.status).toBe(403);
    expect(mocks.checkContractApproval).not.toHaveBeenCalled();
  });

  it('속도 제한 초과 시 429 및 Retry-After 헤더 반환 (호출 0)', async () => {
    mocks.checkParcelRequestLimit.mockResolvedValue({
      ok: false,
      code: 'RATE_LIMITED',
      retryAfterSec: 60,
    });
    const res = await POST(checkReq('CJ'), {
      params: Promise.resolve({ code: 'CJ' }),
    });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
    expect(mocks.checkContractApproval).not.toHaveBeenCalled();
  });

  it('정상 승인 확인 요청 시 200 반환', async () => {
    const res = await POST(checkReq('CJ'), {
      params: Promise.resolve({ code: 'CJ' }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.approval).toBe('APPROVED');
    expect(mocks.checkContractApproval).toHaveBeenCalled();
  });
});
