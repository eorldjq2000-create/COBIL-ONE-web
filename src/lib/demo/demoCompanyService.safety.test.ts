import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  getAdminApp: vi.fn(),
}));

import { createDemoCompany, purgeExpiredDemoCompanies } from './demoCompanyService';

describe('demoCompanyService credential safety and purge tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('createDemoCompany does NOT leak passwords or MFA secrets in return object or accounts', async () => {
    const mockDb = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          set: vi.fn().mockResolvedValue(true),
          collection: vi.fn().mockReturnValue({
            doc: vi.fn().mockReturnValue({ set: vi.fn().mockResolvedValue(true) }),
          }),
        }),
      }),
      batch: vi.fn().mockReturnValue({
        set: vi.fn(),
        commit: vi.fn().mockResolvedValue(true),
      }),
    };
    const mockAuth = {
      updateUser: vi.fn().mockResolvedValue(true),
      createUser: vi.fn().mockResolvedValue(true),
    };

    const res = await createDemoCompany({ label: '안전데모' }, { db: mockDb, auth: mockAuth });
    expect(res).not.toHaveProperty('tempPassword');
    expect(res).not.toHaveProperty('password');
    for (const acc of res.accounts) {
      expect(acc).not.toHaveProperty('tempPassword');
      expect(acc).not.toHaveProperty('password');
      expect(acc).not.toHaveProperty('mfa_secret');
      expect(acc).not.toHaveProperty('mfaSecret');
    }
  });

  it('purgeExpiredDemoCompanies deletes Auth accounts and Users docs with exact call counts', async () => {
    const past = new Date(Date.now() - 3600000);
    const mockUser1Delete = vi.fn().mockResolvedValue(true);
    const mockUser2Delete = vi.fn().mockResolvedValue(true);
    const mockUser3Delete = vi.fn().mockResolvedValue(true);

    const mockUserDocs = [
      { id: 'DEMO-EXPD-user-master', ref: { delete: mockUser1Delete } },
      { id: 'DEMO-EXPD-user-admin', ref: { delete: mockUser2Delete } },
      { id: 'DEMO-EXPD-user-staff', ref: { delete: mockUser3Delete } },
    ];

    const mockCompanyDoc = {
      id: 'DEMO-EXPD',
      data: () => ({ isDemoMode: true, demo_expires_at: past }),
      ref: {
        listCollections: vi.fn().mockResolvedValue([]),
        set: vi.fn().mockResolvedValue(true),
      },
    };

    const mockDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'Companies') {
          return {
            where: vi.fn().mockReturnValue({
              get: vi.fn().mockResolvedValue({ docs: [mockCompanyDoc] }),
            }),
          };
        }
        if (colName === 'Users') {
          return {
            where: vi.fn().mockReturnValue({
              get: vi.fn().mockResolvedValue({ docs: mockUserDocs }),
            }),
          };
        }
        return { where: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ docs: [] }) };
      }),
      recursiveDelete: vi.fn().mockResolvedValue(true),
    };

    const mockAuth = {
      deleteUser: vi.fn().mockResolvedValue(true),
    };

    const res = await purgeExpiredDemoCompanies({ db: mockDb, auth: mockAuth }, new Date());
    expect(res.count).toBe(1);
    expect(res.purgedCodes).toEqual(['DEMO-EXPD']);

    // Assert exact deletion call counts for Auth accounts and Users documents
    expect(mockAuth.deleteUser).toHaveBeenCalledTimes(3);
    expect(mockAuth.deleteUser).toHaveBeenCalledWith('DEMO-EXPD-user-master');
    expect(mockAuth.deleteUser).toHaveBeenCalledWith('DEMO-EXPD-user-admin');
    expect(mockAuth.deleteUser).toHaveBeenCalledWith('DEMO-EXPD-user-staff');

    expect(mockUser1Delete).toHaveBeenCalledTimes(1);
    expect(mockUser2Delete).toHaveBeenCalledTimes(1);
    expect(mockUser3Delete).toHaveBeenCalledTimes(1);
  });
});
