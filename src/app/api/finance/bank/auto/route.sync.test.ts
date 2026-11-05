import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as postSync } from './sync/route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
  mockDb: {
    doc: vi.fn(),
    collection: vi.fn(),
    runTransaction: vi.fn(),
  },
  mockBuildBankProvider: vi.fn(),
  saveConnectionAccount: vi.fn(),
  removeConnectionAccount: vi.fn(),
  getConnectionDoc: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mocks.mockDb }));
vi.mock('@/lib/bank/providers/bankProviderFactory', () => ({ buildBankProvider: mocks.mockBuildBankProvider }));
vi.mock('@/lib/codef/codefConnectionStore', () => ({
  saveConnectionAccount: mocks.saveConnectionAccount,
  removeConnectionAccount: mocks.removeConnectionAccount,
  getConnectionDoc: mocks.getConnectionDoc,
  acquireSyncLockAndCheckLimit: vi.fn().mockResolvedValue({ connection: {}, newDailyCount: 1 }),
  releaseSyncLock: vi.fn().mockResolvedValue(undefined),
  computeAccountHash: (acc: string) => `hash_${acc}`,
  matchAccountHash: (stored: string, target: string) => stored === `hash_${target}` || stored === target,
}));

describe('POST /api/finance/bank/auto/sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP-1', role: 'admin' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.mockDb.doc.mockReturnValue({
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ bank_auto_enabled: true, biz_no: '220-81-62517', activeModules: { addon_bank: { status: 'ACTIVE', qty: 2 } } }) }),
    });
  });

  it('returns 400 when period exceeds 92 days (SPEC §6)', async () => {
    const req = new NextRequest('http://localhost:3000/api/finance/bank/auto/sync', {
      method: 'POST',
      body: JSON.stringify({ from: '2026-01-01', to: '2026-05-01' }),
    });
    const res = await postSync(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('PERIOD_EXCEEDED');
  });

  it('returns 409 PROVIDER_NOT_CONFIGURED when provider keys missing (never fake success)', async () => {
    mocks.mockBuildBankProvider.mockResolvedValue({ ok: false, code: 'PROVIDER_NOT_CONFIGURED' });
    const req = new NextRequest('http://localhost:3000/api/finance/bank/auto/sync', {
      method: 'POST',
      body: JSON.stringify({ from: '2026-10-01', to: '2026-11-04' }),
    });
    const res = await postSync(req);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('PROVIDER_NOT_CONFIGURED');
  });

  it('returns 401 when unauthenticated', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const req = new NextRequest('http://localhost:3000/api/finance/bank/auto/sync', {
      method: 'POST',
      body: JSON.stringify({ from: '2026-11-01', to: '2026-11-04' }),
    });
    const res = await postSync(req);
    expect(res.status).toBe(401);
  });

  it('returns 400 BIZ_NO_REQUIRED with 0 external calls and 0 writes when biz_no is missing or invalid', async () => {
    const mockRequestJob = vi.fn();
    mocks.mockBuildBankProvider.mockResolvedValue({
      ok: true,
      provider: { requestJob: mockRequestJob },
    });
    mocks.getConnectionDoc.mockResolvedValue({
      accounts: [{ organization: '0004', kind: 'BANK' }],
    });
    mocks.mockDb.doc.mockReturnValue({
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ bank_auto_enabled: true, biz_no: '1234567890' }) }),
    });

    const req = new NextRequest('http://localhost:3000/api/finance/bank/auto/sync', {
      method: 'POST',
      body: JSON.stringify({ from: '2026-11-01', to: '2026-11-04' }),
    });
    const res = await postSync(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('BIZ_NO_REQUIRED');
    expect(mockRequestJob).not.toHaveBeenCalled();
    expect(mocks.mockDb.collection).not.toHaveBeenCalled();
  });

  it('requestJob receives accountNo from acc.account_no, not organization code', async () => {
    const mockRequestJob = vi.fn().mockResolvedValue({ ok: true, jobId: 'job-1' });
    const mockSearch = vi.fn().mockResolvedValue({ ok: true, transactions: [] });
    mocks.mockBuildBankProvider.mockResolvedValue({
      ok: true,
      provider: { requestJob: mockRequestJob, search: mockSearch },
    });
    mocks.getConnectionDoc.mockResolvedValue({
      accounts: [{ organization: '0004', kind: 'BANK', account_no: '987-654-321' }],
    });
    mocks.mockDb.doc.mockReturnValue({
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ bank_auto_enabled: true, biz_no: '220-81-62517' }) }),
    });
    mocks.mockDb.collection.mockReturnValue({
      where: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ docs: [] }),
    });

    const req = new NextRequest('http://localhost:3000/api/finance/bank/auto/sync', {
      method: 'POST',
      body: JSON.stringify({ from: '2026-11-01', to: '2026-11-04' }),
    });
    await postSync(req);
    expect(mockRequestJob).toHaveBeenCalledWith(
      expect.objectContaining({
        bankCode: '0004',
        accountNo: '987-654-321',
      })
    );
  });
});
