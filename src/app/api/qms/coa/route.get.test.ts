import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({
  checkModuleEntitlement: mocks.checkModuleEntitlement,
}));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  checkWritePermission: vi.fn(async () => true),
}));

import { GET } from './route';

const makeGetReq = (url: string) => new NextRequest(url, { method: 'GET' });
const mockAdmin = { status: 200, userData: { company_code: 'COMP-1', role: 'ADMIN', uid: 'u1' } };

function setupDb(coasColMock: Record<string, unknown>) {
  const mockCompanyDoc = { collection: vi.fn(() => coasColMock) };
  const mockDoc = vi.fn(() => mockCompanyDoc);
  const mockCollection = vi.fn(() => ({ doc: mockDoc }));
  mocks.getAdminDb.mockReturnValue({ collection: mockCollection });
  return { mockCollection, mockDoc };
}

describe('GET /api/qms/coa', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.verifyUser.mockResolvedValue(mockAdmin);
  });

  it('returns 401 when authentication fails', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await GET(makeGetReq('http://localhost:3000/api/qms/coa'));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Unauthorized');
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('returns 401 when company_code is missing', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { role: 'ADMIN', uid: 'u1' } });
    const res = await GET(makeGetReq('http://localhost:3000/api/qms/coa'));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Company code missing');
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('returns 403 when qms module is not entitled', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: 'QMS required' });
    const res = await GET(makeGetReq('http://localhost:3000/api/qms/coa'));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('QMS required');
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('returns 403 when view permission is denied', async () => {
    mocks.checkViewPermission.mockResolvedValue(false);
    const res = await GET(makeGetReq('http://localhost:3000/api/qms/coa'));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('품질 권한이 없습니다.');
  });

  it('ensures queries target token company path and never an arbitrary company', async () => {
    const { mockCollection, mockDoc } = setupDb({
      doc: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({
          exists: true,
          id: 'coa-1',
          data: () => ({ coa_number: 'COA-001' }),
        }),
      })),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'TOKEN_COMP', role: 'ADMIN', uid: 'u1' },
    });

    const res = await GET(makeGetReq('http://localhost:3000/api/qms/coa?id=coa-1&company=OTHER'));
    expect(res.status).toBe(200);
    expect(mockCollection).toHaveBeenCalledWith('Companies');
    expect(mockDoc).toHaveBeenCalledWith('TOKEN_COMP');
  });

  it('returns single coa by id with 200', async () => {
    const coaData = { coa_number: 'COA-2026-001', inspection_id: 'i1', final_judgment: 'PASS' };
    const mockCoasDoc = vi.fn(() => ({
      get: vi.fn().mockResolvedValue({ exists: true, id: 'coa-99', data: () => coaData }),
    }));
    setupDb({ doc: mockCoasDoc });

    const res = await GET(makeGetReq('http://localhost:3000/api/qms/coa?id=coa-99'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.coa.id).toBe('coa-99');
    expect(body.coa.coa_number).toBe('COA-2026-001');
    expect(mockCoasDoc).toHaveBeenCalledWith('coa-99');
  });

  it('returns 404 when coa id does not exist', async () => {
    setupDb({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) });
    const res = await GET(makeGetReq('http://localhost:3000/api/qms/coa?id=unknown'));
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('성적서를 찾을 수 없습니다.');
  });

  it('returns coa by inspection_id with 200', async () => {
    const coaData = { coa_number: 'COA-INSP-01', inspection_id: 'insp-7', final_judgment: 'PASS' };
    const mockWhere = vi.fn(() => ({
      limit: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({
          empty: false,
          docs: [{ id: 'doc-7', data: () => coaData }],
        }),
      })),
    }));
    setupDb({ where: mockWhere });

    const res = await GET(makeGetReq('http://localhost:3000/api/qms/coa?inspection_id=insp-7'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.coa.id).toBe('doc-7');
    expect(mockWhere).toHaveBeenCalledWith('inspection_id', '==', 'insp-7');
  });

  it('returns 404 when inspection_id has no coa', async () => {
    setupDb({
      where: vi.fn(() => ({
        limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ empty: true, docs: [] }) })),
      })),
    });
    const res = await GET(makeGetReq('http://localhost:3000/api/qms/coa?inspection_id=none'));
    expect(res.status).toBe(404);
  });

  it('returns list of 50 coas ordered by issued_at desc when no params', async () => {
    const mockOrderBy = vi.fn(() => ({
      limit: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({
          docs: [
            { id: 'c1', data: () => ({ coa_number: 'COA-1', issued_at: '2026-10-02' }) },
            { id: 'c2', data: () => ({ coa_number: 'COA-2', issued_at: '2026-10-01' }) },
          ],
        }),
      })),
    }));
    setupDb({ orderBy: mockOrderBy });

    const res = await GET(makeGetReq('http://localhost:3000/api/qms/coa'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.coas).toHaveLength(2);
    expect(mockOrderBy).toHaveBeenCalledWith('issued_at', 'desc');
  });
});
