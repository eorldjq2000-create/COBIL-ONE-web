import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkParcelRequestLimit: vi.fn(),
  saveContract: vi.fn(),
  listContracts: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => ({})) }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/lib/logistics/parcelRateLimit', () => ({
  checkParcelRequestLimit: mocks.checkParcelRequestLimit,
}));
vi.mock('@/services/logistics/carrierContracts', () => ({
  saveContract: mocks.saveContract,
  listContracts: mocks.listContracts,
}));

import { GET, POST } from './route';

describe('Contracts API Route (/api/logistics/parcel/contracts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_admin',
      userData: {
        company_code: 'COMP_A',
        role: 'admin',
      },
    });
    mocks.checkParcelRequestLimit.mockResolvedValue({ ok: true });
    mocks.saveContract.mockResolvedValue({
      status: 201,
      body: { carrier_code: 'CJ', active: true },
    });
    mocks.listContracts.mockResolvedValue([
      { carrier_code: 'CJ', active: true },
    ]);
  });

  const postReq = (body: any, headers?: Record<string, string>) =>
    new NextRequest('http://localhost/api/logistics/parcel/contracts', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': '1234567890123456',
        ...headers,
      },
    });

  const getReq = () =>
    new NextRequest('http://localhost/api/logistics/parcel/contracts', {
      method: 'GET',
    });

  it('미인증 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'UNAUTHORIZED' });
    const res = await POST(postReq({ carrier_code: 'CJ' }));
    expect(res.status).toBe(401);
    expect(mocks.saveContract).not.toHaveBeenCalled();
  });

  it('권한 없음 시 403 CONTRACT_FORBIDDEN (최상위 canManageSettings만 있는 사용자)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff_1',
      userData: {
        company_code: 'COMP_A',
        role: 'staff',
        canManageSettings: true, // 잘못된 최상위 필드
      },
    });
    const res = await POST(postReq({ carrier_code: 'CJ' }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('CONTRACT_FORBIDDEN');
    expect(mocks.saveContract).not.toHaveBeenCalled();
  });

  it('canManageWarehouse 권한만 가진 직원은 GET 200, POST 403', async () => {
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff_warehouse',
      userData: {
        company_code: 'COMP_A',
        role: 'staff',
        custom_permissions: { canManageWarehouse: true },
      },
    });

    const getRes = await GET(getReq());
    expect(getRes.status).toBe(200);

    const postRes = await POST(postReq({ carrier_code: 'CJ' }));
    expect(postRes.status).toBe(403);
    expect(mocks.saveContract).not.toHaveBeenCalled();
  });

  it('속도 제한 초과 시 429 및 Retry-After 헤더 반환 (쓰기 0)', async () => {
    mocks.checkParcelRequestLimit.mockResolvedValue({
      ok: false,
      code: 'RATE_LIMITED',
      retryAfterSec: 45,
    });
    const res = await POST(postReq({ carrier_code: 'CJ' }));
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('45');
    expect(mocks.saveContract).not.toHaveBeenCalled();
  });

  it('정상 계약 저장 시 201 반환', async () => {
    const res = await POST(postReq({ carrier_code: 'CJ' }));
    expect(res.status).toBe(201);
    expect(mocks.saveContract).toHaveBeenCalled();
  });

  it('정상 계약 목록 조회 시 200 반환', async () => {
    const res = await GET(getReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.contracts.length).toBe(1);
  });
});
