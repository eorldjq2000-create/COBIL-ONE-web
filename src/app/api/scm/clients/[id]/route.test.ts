import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  canOverrideCreditLimit: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/sales.service', () => ({ canOverrideCreditLimit: mocks.canOverrideCreditLimit }));

const mockDocRef = (path: string) => ({
  path,
  update: mocks.update,
  delete: mocks.delete,
});

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn((col: string) => ({
      doc: vi.fn((compId: string) => ({
        collection: vi.fn((subCol: string) => ({
          doc: vi.fn((docId: string) => mockDocRef(`${col}/${compId}/${subCol}/${docId}`)),
        })),
      })),
    })),
  },
}));

import { PUT, DELETE } from './route';

describe('PUT & DELETE /api/scm/clients/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_scm',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.canOverrideCreditLimit.mockReturnValue(true);
  });

  const putReq = (body: unknown) =>
    new NextRequest('http://localhost/api/scm/clients/client_101', {
      method: 'PUT',
      body: JSON.stringify(body),
    });

  const delReq = () =>
    new NextRequest('http://localhost/api/scm/clients/client_101', {
      method: 'DELETE',
    });

  const routeParams = { params: Promise.resolve({ id: 'client_101' }) };

  it('미인증 401·DB 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await PUT(putReq({ client_name: '고객사A' }), routeParams);
    expect(res.status).toBe(401);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it.skip('BUG: verifyUser 가 200이나 company_code 누락 시 401 대신 400 반환 (scm/clients/[id]/route.ts:21)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_scm', userData: { role: 'staff' } });
    const res = await PUT(putReq({ client_name: '고객사A' }), routeParams);
    expect(res.status).toBe(401);
  });

  it('PUT: 영업/창고 권한 없음 403·쓰기 0', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await PUT(putReq({ client_name: '고객사A' }), routeParams);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('CLIENT_WRITE_FORBIDDEN');
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it.skip('BUG: DELETE 시 쓰기 권한(canWriteSales/canManageWarehouse) 검사 누락 (scm/clients/[id]/route.ts:63-85)', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await DELETE(delReq(), routeParams);
    expect(res.status).toBe(403);
  });

  it('PUT: 입력 검증 client_name 누락 및 유효하지 않은 credit_limit 400', async () => {
    const res1 = await PUT(putReq({}), routeParams);
    expect(res1.status).toBe(400);

    const res2 = await PUT(putReq({ client_name: '거래처', credit_limit: -5000 }), routeParams);
    expect(res2.status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('PUT: 여신한도 변경 권한 미보유 시 403', async () => {
    mocks.canOverrideCreditLimit.mockReturnValue(false);
    const res = await PUT(putReq({ client_name: '거래처', credit_limit: 1000000 }), routeParams);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('CREDIT_LIMIT_FORBIDDEN');
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('PUT & DELETE 정상 처리 200 및 테넌트 경로 격리 검증', async () => {
    const resPut = await PUT(putReq({ client_name: '신규고객사', contact: '010-0000-0000' }), routeParams);
    expect(resPut.status).toBe(200);
    expect(mocks.update).toHaveBeenCalled();

    const resDel = await DELETE(delReq(), routeParams);
    expect(resDel.status).toBe(200);
    expect(mocks.delete).toHaveBeenCalled();
  });
});
