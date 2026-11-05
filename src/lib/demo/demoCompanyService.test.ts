import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  getAdminApp: vi.fn(),
}));

import {
  isDemoCompany,
  assertIsDemoCompany,
  generateDemoCompanyCode,
  resetDemoCompany,
  purgeExpiredDemoCompanies,
} from './demoCompanyService';

describe('demoCompanyService CRITICAL SAFETY GUARD tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('isDemoCompany validates DEMO- prefix and isDemoMode flag', () => {
    expect(isDemoCompany('DEMO-261104-ABCD')).toBe(true);
    expect(isDemoCompany('DEMO-261104-ABCD', { isDemoMode: true })).toBe(true);
    expect(isDemoCompany('DEMO-261104-ABCD', { isDemoMode: false })).toBe(false);
    expect(isDemoCompany('COBIL_HQ')).toBe(false);
    expect(isDemoCompany('REAL_CORP', { isDemoMode: true })).toBe(false);
    expect(isDemoCompany('')).toBe(false);
  });

  it('assertIsDemoCompany throws immediately for non-DEMO companies', async () => {
    const mockDb = {
      collection: vi.fn(),
    };
    await expect(assertIsDemoCompany('COBIL_HQ', mockDb)).rejects.toThrow('CRITICAL_SAFETY_VIOLATION');
    await expect(assertIsDemoCompany('COMPANY-123', mockDb)).rejects.toThrow('CRITICAL_SAFETY_VIOLATION');
    expect(mockDb.collection).not.toHaveBeenCalled();
  });

  it('assertIsDemoCompany throws if company doc has isDemoMode !== true', async () => {
    const mockDb = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ isDemoMode: false, company_code: 'DEMO-FAKE' }),
          }),
        }),
      }),
    };
    await expect(assertIsDemoCompany('DEMO-FAKE', mockDb)).rejects.toThrow('CRITICAL_SAFETY_VIOLATION');
  });

  it('resetDemoCompany REFUSES to touch real production company', async () => {
    const recursiveDelete = vi.fn();
    const mockDb = {
      collection: vi.fn(),
      recursiveDelete,
    };

    await expect(resetDemoCompany('PROD_ENTERPRISE', { db: mockDb })).rejects.toThrow('CRITICAL_SAFETY_VIOLATION');
    expect(recursiveDelete).not.toHaveBeenCalled();
  });

  it('purgeExpiredDemoCompanies NEVER purges non-DEMO companies even if expired', async () => {
    const past = new Date(Date.now() - 3600000);
    const recursiveDelete = vi.fn();
    const setCalls: any[] = [];

    const mockDocs = [
      {
        id: 'REAL_ENTERPRISE',
        data: () => ({ isDemoMode: true, demo_expires_at: past }), // Wrong prefix!
        ref: { listCollections: vi.fn().mockResolvedValue([]), set: vi.fn() },
      },
      {
        id: 'DEMO-VALID-EXPIRED',
        data: () => ({ isDemoMode: true, demo_expires_at: past }),
        ref: {
          listCollections: vi.fn().mockResolvedValue([]),
          set: vi.fn().mockImplementation((val) => setCalls.push(val)),
        },
      },
      {
        id: 'DEMO-VALID-FUTURE',
        data: () => ({ isDemoMode: true, demo_expires_at: new Date(Date.now() + 86400000) }),
        ref: { listCollections: vi.fn().mockResolvedValue([]), set: vi.fn() },
      },
    ];

    const mockDb = {
      collection: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({ docs: mockDocs }),
        }),
      }),
      recursiveDelete,
    };

    const res = await purgeExpiredDemoCompanies(mockDb, new Date());
    expect(res.count).toBe(1);
    expect(res.purgedCodes).toEqual(['DEMO-VALID-EXPIRED']);
    expect(setCalls).toHaveLength(1);
    expect(setCalls[0].status).toBe('PURGED');
  });

  it('generateDemoCompanyCode formats correctly', () => {
    const code = generateDemoCompanyCode();
    expect(code).toMatch(/^DEMO-\d{6}-[A-Z0-9]{4}$/);
  });

  it('Task 5: epoch 0 fixture (관리자 즉시 만료)는 계정과 데이터가 정상 파기된다', async () => {
    const epoch0Iso = new Date(0).toISOString();
    const recursiveDelete = vi.fn();
    const setCalls: any[] = [];
    const deleteUserMock = vi.fn().mockResolvedValue(undefined);
    const userDocDelete = vi.fn().mockResolvedValue(undefined);

    const mockDocs = [
      {
        id: 'DEMO-EPOCH-ZERO',
        data: () => ({ isDemoMode: true, demo_expires_at: epoch0Iso, status: 'EXPIRED' }),
        ref: {
          listCollections: vi.fn().mockResolvedValue([]),
          set: vi.fn().mockImplementation((val) => setCalls.push(val)),
        },
      },
      {
        id: 'DEMO-NO-EXPIRY',
        data: () => ({ isDemoMode: true, demo_expires_at: null }),
        ref: { listCollections: vi.fn().mockResolvedValue([]), set: vi.fn() },
      },
    ];

    const mockUsersDocs = [
      {
        id: 'user_epoch_0',
        data: () => ({ email: 'u0@demo.kr' }),
        ref: { delete: userDocDelete },
      },
    ];

    const mockDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'Companies') {
          return {
            where: vi.fn().mockReturnValue({
              get: vi.fn().mockResolvedValue({ docs: mockDocs }),
            }),
          };
        }
        if (colName === 'Users') {
          return {
            where: vi.fn().mockReturnValue({
              get: vi.fn().mockResolvedValue({ docs: mockUsersDocs }),
            }),
          };
        }
        return { where: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ docs: [] }) };
      }),
      recursiveDelete,
    };

    const mockAuth = {
      deleteUser: deleteUserMock,
    };

    const res = await purgeExpiredDemoCompanies(mockDb, new Date(), mockAuth);
    expect(res.count).toBe(1);
    expect(res.purgedCodes).toEqual(['DEMO-EPOCH-ZERO']);
    expect(deleteUserMock).toHaveBeenCalledWith('user_epoch_0');
    expect(userDocDelete).toHaveBeenCalled();
    expect(setCalls[0].status).toBe('PURGED');
  });
});
