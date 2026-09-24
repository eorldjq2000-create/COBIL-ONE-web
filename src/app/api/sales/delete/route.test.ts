import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  isAllowedOrigin: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/security/originGuard', () => ({ isAllowedOrigin: mocks.isAllowedOrigin }));

import { DELETE } from './route';

describe('DELETE /api/sales/delete', () => {
  const deleteSpy = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    deleteSpy.mockReset();
    mocks.isAllowedOrigin.mockReturnValue(true);
  });

  it('1. 승인된 수주(status: APPROVED) 삭제 시도 시 409를 반환하고 쓰기는 0회이다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'company-a', role: 'admin' },
    });

    const mockDoc = {
      exists: true,
      data: () => ({ status: 'APPROVED', client: '테스트고객' }),
    };

    const mockDocRef = {
      get: vi.fn().mockResolvedValue(mockDoc),
      delete: deleteSpy,
    };

    const adminDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => mockDocRef),
          })),
        })),
      })),
    };
    mocks.getAdminDb.mockReturnValue(adminDb);

    const req = new NextRequest('http://localhost:3000/api/sales/delete?type=sales_order&id=ord-approved-1', {
      method: 'DELETE',
    });

    const res = await DELETE(req);
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toContain('승인된');
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('2. 허용목록 밖의 컬렉션(type: products) 삭제 시도 시 400을 반환하고 쓰기는 0회이다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'company-a', role: 'admin' },
    });

    const adminDb = {
      collection: vi.fn(),
    };
    mocks.getAdminDb.mockReturnValue(adminDb);

    const req = new NextRequest('http://localhost:3000/api/sales/delete?type=products&id=prod-1', {
      method: 'DELETE',
    });

    const res = await DELETE(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('허용되지 않은');
    expect(adminDb.collection).not.toHaveBeenCalled();
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('3. canWriteSales 권한이 없는 사용자의 삭제 시도는 403을 반환하고 쓰기는 0회이다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-user',
      userData: { company_code: 'company-a', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const adminDb = { collection: vi.fn() };
    mocks.getAdminDb.mockReturnValue(adminDb);

    const req = new NextRequest('http://localhost:3000/api/sales/delete?type=sales_order&id=ord-1', {
      method: 'DELETE',
    });

    const res = await DELETE(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('권한');
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('4. 미승인(PENDING) 수주는 정상적으로 삭제되어 200을 반환하고 delete가 1회 실행된다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'company-a', role: 'admin' },
    });

    const mockDoc = {
      exists: true,
      data: () => ({ status: 'PENDING', client: '테스트고객' }),
    };

    const mockDocRef = {
      get: vi.fn().mockResolvedValue(mockDoc),
      delete: deleteSpy.mockResolvedValue(undefined),
    };

    const adminDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => mockDocRef),
          })),
        })),
      })),
    };
    mocks.getAdminDb.mockReturnValue(adminDb);

    const req = new NextRequest('http://localhost:3000/api/sales/delete?type=sales_order&id=ord-pending-1', {
      method: 'DELETE',
    });

    const res = await DELETE(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(deleteSpy).toHaveBeenCalledTimes(1);
  });
});
