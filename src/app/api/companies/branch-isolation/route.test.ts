import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn(),
  collectChecklist: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyTokenWithMfa: mocks.verifyTokenWithMfa }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('./checklist', () => ({ collectChecklist: mocks.collectChecklist }));

import { GET, POST } from './route';

describe('/api/companies/branch-isolation routes', () => {
  let mockCompanyData: any;
  let updateCalls: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    mockCompanyData = { branch_isolation: false };
    updateCalls = [];
    const mockCompanyRef = {
      get: vi.fn(async () => ({ exists: true, data: () => mockCompanyData })),
      update: vi.fn(async (patch: any) => {
        updateCalls.push(patch);
        Object.assign(mockCompanyData, patch);
      }),
    };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col: string) => col === 'Companies' ? { doc: vi.fn(() => mockCompanyRef) } : {}),
    });
    mocks.collectChecklist.mockResolvedValue({
      residual: { total: 0, byCollection: {} },
      companyWideStaff: [],
      orphan: { staff: 0, branchNames: 0 },
      hqListVersion: 'hash-version-1',
      ready: true,
    });
  });

  const req = (method: 'GET' | 'POST', body?: any) =>
    new NextRequest('http://localhost:3000/api/companies/branch-isolation', {
      method,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  const authMaster = () =>
    mocks.verifyTokenWithMfa.mockResolvedValue({
      status: 200,
      uid: 'u-master',
      userData: { role: 'master', company_code: 'COMP_A' },
    });

  it('rejects unauthenticated user with 401', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    expect((await GET(req('GET'))).status).toBe(401);
    expect((await POST(req('POST', { enabled: true }))).status).toBe(401);
  });

  it('rejects admin and staff callers with 403', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      status: 200,
      uid: 'u-admin',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    expect((await GET(req('GET'))).status).toBe(403);
    mocks.verifyTokenWithMfa.mockResolvedValue({
      status: 200,
      uid: 'u-staff',
      userData: { role: 'staff', company_code: 'COMP_A' },
    });
    expect((await POST(req('POST', { enabled: true }))).status).toBe(403);
  });

  it('returns 200 and checklist structure on GET', async () => {
    authMaster();
    mockCompanyData.branch_isolation = true;
    const res = await GET(req('GET'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.enabled).toBe(true);
    expect(data.checklist.ready).toBe(true);
    expect(data.checklist.hqListVersion).toBe('hash-version-1');
  });

  it('rejects string "true" in POST body with 400', async () => {
    authMaster();
    expect((await POST(req('POST', { enabled: 'true' }))).status).toBe(400);
  });

  it('returns changed:false with 0 updates and 0 WORM logs if value is identical', async () => {
    authMaster();
    mockCompanyData.branch_isolation = false;
    const res = await POST(req('POST', { enabled: false }));
    expect(res.status).toBe(200);
    expect((await res.json()).changed).toBe(false);
    expect(updateCalls).toHaveLength(0);
    expect(mocks.logWORMEvent).not.toHaveBeenCalled();
  });

  it('turns off isolation successfully with 1 update and 1 WORM log', async () => {
    authMaster();
    mockCompanyData.branch_isolation = true;
    const res = await POST(req('POST', { enabled: false }));
    expect(res.status).toBe(200);
    expect((await res.json()).changed).toBe(true);
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0].branch_isolation).toBe(false);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
  });

  it('rejects turning on with 409 CHECKLIST_NOT_READY when residual > 0 or orphan > 0', async () => {
    authMaster();
    mocks.collectChecklist.mockResolvedValueOnce({
      residual: { total: 4, byCollection: { SalesOrders: 4 } },
      companyWideStaff: [],
      orphan: { staff: 0, branchNames: 0 },
      hqListVersion: 'hash-version-1',
      ready: false,
    });
    const resResid = await POST(req('POST', { enabled: true, confirmHqListVersion: 'hash-version-1' }));
    expect(resResid.status).toBe(409);
    expect((await resResid.json()).code).toBe('CHECKLIST_NOT_READY');

    mocks.collectChecklist.mockResolvedValueOnce({
      residual: { total: 0, byCollection: {} },
      companyWideStaff: [],
      orphan: { staff: 2, branchNames: 0 },
      hqListVersion: 'hash-version-1',
      ready: false,
    });
    const resOrphan = await POST(req('POST', { enabled: true, confirmHqListVersion: 'hash-version-1' }));
    expect(resOrphan.status).toBe(409);
    expect((await resOrphan.json()).code).toBe('CHECKLIST_NOT_READY');
    expect(updateCalls).toHaveLength(0);
  });

  it('rejects turning on with 409 HQ_LIST_CHANGED when version mismatches', async () => {
    authMaster();
    mocks.collectChecklist.mockResolvedValue({
      residual: { total: 0, byCollection: {} },
      companyWideStaff: [],
      orphan: { staff: 0, branchNames: 0 },
      hqListVersion: 'hash-new-version',
      ready: true,
    });
    const res = await POST(req('POST', { enabled: true, confirmHqListVersion: 'hash-old-version' }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('HQ_LIST_CHANGED');
    expect(updateCalls).toHaveLength(0);
  });

  it('turns on isolation when ready and version matches with 1 update and 1 WORM log', async () => {
    authMaster();
    const res = await POST(req('POST', { enabled: true, confirmHqListVersion: 'hash-version-1' }));
    expect(res.status).toBe(200);
    expect((await res.json()).changed).toBe(true);
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0].branch_isolation).toBe(true);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
  });

  it('still returns 200 if WORM logging fails', async () => {
    authMaster();
    mocks.logWORMEvent.mockRejectedValue(new Error('WORM disk write failed'));
    const res = await POST(req('POST', { enabled: true, confirmHqListVersion: 'hash-version-1' }));
    expect(res.status).toBe(200);
    expect((await res.json()).changed).toBe(true);
  });
});
