import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockUserDoc,
  mockCompanyDoc,
  mockAuditRef,
  mockUserRef,
  mockCompanyRef,
  mockAdminDb,
  mockDeleteUser,
  authContext,
} = vi.hoisted(() => {
  const userDoc = {
    data: vi.fn(),
    exists: true,
  };

  const companyDoc = {
    data: vi.fn(),
    exists: true,
  };

  const auditRef = {
    set: vi.fn().mockResolvedValue(true),
  };

  const userRef = {
    get: vi.fn().mockResolvedValue(userDoc),
    update: vi.fn().mockResolvedValue(true),
  };

  const companyRef = {
    get: vi.fn().mockResolvedValue(companyDoc),
    update: vi.fn().mockResolvedValue(true),
  };

  const adminDb = {
    collection: vi.fn((col: string) => ({
      doc: vi.fn(() => {
        if (col === 'Users') return userRef;
        if (col === 'Companies') return companyRef;
        if (col === 'AuditLog') return auditRef;
        return { get: vi.fn(), set: vi.fn(), update: vi.fn() };
      }),
    })),
    runTransaction: vi.fn(async (updateFunction: any) => {
      const mockTransaction = {
        get: vi.fn(async (ref: any) => ref.get()),
        update: vi.fn(async (ref: any, data: any) => ref.update(data)),
        set: vi.fn(async (ref: any, data: any) => ref.set(data)),
      };
      return await updateFunction(mockTransaction);
    }),
  };

  const deleteUser = vi.fn().mockResolvedValue(true);

  const authCtx = {
    current: {
      uid: 'user-uid-1',
      userData: { role: 'staff', company_code: 'COMP-1' },
    } as any,
  };

  return {
    mockUserDoc: userDoc,
    mockCompanyDoc: companyDoc,
    mockAuditRef: auditRef,
    mockUserRef: userRef,
    mockCompanyRef: companyRef,
    mockAdminDb: adminDb,
    mockDeleteUser: deleteUser,
    authContext: authCtx,
  };
});

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: mockAdminDb,
  getAdminDb: () => mockAdminDb,
  getAdminApp: () => ({}),
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    deleteUser: mockDeleteUser,
  }),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(async () => authContext.current),
}));

import { POST as withdrawPost } from './route';

describe('POST /api/auth/withdraw', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authContext.current = {
      uid: 'user-uid-1',
      userData: { role: 'staff', company_code: 'COMP-1' },
    };
    mockUserDoc.exists = true;
    mockCompanyDoc.exists = true;
  });

  it('인증되지 않은 사용자는 401을 반환해야 한다', async () => {
    authContext.current = { error: 'Unauthorized', status: 401 };
    const req = new NextRequest('http://localhost:3000/api/auth/withdraw', { method: 'POST' });
    const res = await withdrawPost(req);
    expect(res.status).toBe(401);
    expect(mockAdminDb.runTransaction).not.toHaveBeenCalled();
  });

  it('폐업되지 않은 회사의 대표(master)는 409 에러와 쓰기 0회여야 한다', async () => {
    authContext.current = {
      uid: 'master-uid',
      userData: { role: 'master', company_code: 'ACTIVE-COMP' },
    };

    mockUserDoc.data.mockReturnValue({
      role: 'master',
      company_code: 'ACTIVE-COMP',
    });

    mockCompanyDoc.data.mockReturnValue({
      status: 'ACTIVE',
      company_code: 'ACTIVE-COMP',
    });

    const req = new NextRequest('http://localhost:3000/api/auth/withdraw', { method: 'POST' });
    const res = await withdrawPost(req);
    const data = await res.json();

    expect(res.status).toBe(409);
    expect(data.error).toContain('먼저 회사 폐업 또는 대표 이양');
    expect(mockAdminDb.runTransaction).not.toHaveBeenCalled();
    expect(mockUserRef.update).not.toHaveBeenCalled();
    expect(mockDeleteUser).not.toHaveBeenCalled();
  });

  it('폐업된 회사의 대표(master)는 정상적으로 탈퇴되어야 한다', async () => {
    authContext.current = {
      uid: 'master-uid',
      userData: { role: 'master', company_code: 'DELETED-COMP' },
    };

    mockUserDoc.data.mockReturnValue({
      role: 'master',
      company_code: 'DELETED-COMP',
    });

    mockCompanyDoc.data.mockReturnValue({
      status: 'DELETED',
      deleted_at: new Date(),
      company_code: 'DELETED-COMP',
    });

    const req = new NextRequest('http://localhost:3000/api/auth/withdraw', { method: 'POST' });
    const res = await withdrawPost(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(mockAdminDb.runTransaction).toHaveBeenCalledTimes(1);
    expect(mockUserRef.update).toHaveBeenCalled();
  });

  it('일반 직원은 정상적으로 탈퇴 처리되어야 한다', async () => {
    authContext.current = {
      uid: 'staff-uid',
      userData: { role: 'staff', company_code: 'ACTIVE-COMP' },
    };

    mockUserDoc.data.mockReturnValue({
      role: 'staff',
      company_code: 'ACTIVE-COMP',
    });

    mockCompanyDoc.data.mockReturnValue({
      status: 'ACTIVE',
      company_code: 'ACTIVE-COMP',
    });

    const req = new NextRequest('http://localhost:3000/api/auth/withdraw', { method: 'POST' });
    const res = await withdrawPost(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(mockAdminDb.runTransaction).toHaveBeenCalledTimes(1);
    expect(mockUserRef.update).toHaveBeenCalled();
  });
});
