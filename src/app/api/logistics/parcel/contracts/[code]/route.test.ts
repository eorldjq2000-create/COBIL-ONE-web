import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  updateContract: vi.fn(),
  deactivateContract: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => ({})) }));
vi.mock('@/services/logistics/carrierContracts', () => ({
  updateContract: mocks.updateContract,
  deactivateContract: mocks.deactivateContract,
}));

import { PATCH } from './route';
import { POST as deactivatePOST } from './deactivate/route';

describe('Contract by code Route ([code])', () => {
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
    mocks.updateContract.mockResolvedValue({
      status: 200,
      body: { carrier_code: 'CJ', active: true },
    });
    mocks.deactivateContract.mockResolvedValue({
      status: 200,
      body: { ok: true, active: false },
    });
  });

  const patchReq = (body: any) =>
    new NextRequest('http://localhost/api/logistics/parcel/contracts/CJ', {
      method: 'PATCH',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
    });

  const deactivateReq = () =>
    new NextRequest('http://localhost/api/logistics/parcel/contracts/CJ/deactivate', {
      method: 'POST',
    });

  it('허용되지 않은 택배사 코드 요청 시 404 CARRIER_NOT_FOUND', async () => {
    const res = await PATCH(
      new NextRequest('http://localhost/api/logistics/parcel/contracts/INVALID', {
        method: 'PATCH',
        body: JSON.stringify({ updated_at: '2026-10-10' }),
      }),
      { params: Promise.resolve({ code: 'INVALID' }) }
    );
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('CARRIER_NOT_FOUND');
    expect(mocks.updateContract).not.toHaveBeenCalled();
  });

  it('수정(PATCH) 권한 없음 시 403 CONTRACT_FORBIDDEN', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff_1',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    const res = await PATCH(patchReq({ updated_at: '2026-10-10' }), {
      params: Promise.resolve({ code: 'CJ' }),
    });
    expect(res.status).toBe(403);
    expect(mocks.updateContract).not.toHaveBeenCalled();
  });

  it('수정(PATCH) 정상 호출 시 200 반환', async () => {
    const res = await PATCH(patchReq({ updated_at: '2026-10-10' }), {
      params: Promise.resolve({ code: 'CJ' }),
    });
    expect(res.status).toBe(200);
    expect(mocks.updateContract).toHaveBeenCalled();
  });

  it('해지(deactivate) 허용되지 않은 코드 시 404', async () => {
    const res = await deactivatePOST(deactivateReq(), {
      params: Promise.resolve({ code: 'UNKNOWN_CODE' }),
    });
    expect(res.status).toBe(404);
    expect(mocks.deactivateContract).not.toHaveBeenCalled();
  });

  it('해지(deactivate) 권한 없음 시 403 CONTRACT_FORBIDDEN', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff_1',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    const res = await deactivatePOST(deactivateReq(), {
      params: Promise.resolve({ code: 'CJ' }),
    });
    expect(res.status).toBe(403);
    expect(mocks.deactivateContract).not.toHaveBeenCalled();
  });

  it('해지(deactivate) 정상 호출 시 200 반환', async () => {
    const res = await deactivatePOST(deactivateReq(), {
      params: Promise.resolve({ code: 'CJ' }),
    });
    expect(res.status).toBe(200);
    expect(mocks.deactivateContract).toHaveBeenCalled();
  });
});
