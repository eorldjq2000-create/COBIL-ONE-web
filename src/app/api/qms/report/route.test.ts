import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  qmsDenied: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/qms/qmsPermission', () => ({ qmsDenied: mocks.qmsDenied }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET } from './route';

const makeReq = (url: string) => new NextRequest(url, { method: 'GET' });
const mockUserData = { company_code: 'COMP-1', uid: 'user-1', role: 'member' };

function createQueryChain(docs: any[] = []) {
  const chain: any = {
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    get: vi.fn().mockResolvedValue({ docs }),
  };
  return chain;
}

describe('GET /api/qms/report', () => {
  let inspChain: any;
  let ncrChain: any;
  let capaChain: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: mockUserData });
    mocks.qmsDenied.mockResolvedValue(null);

    inspChain = createQueryChain([]);
    ncrChain = createQueryChain([]);
    capaChain = createQueryChain([]);

    const mockCollection = vi.fn((colName: string) => {
      if (colName === 'qms_inspection_results') return inspChain;
      if (colName === 'qms_ncrs') return ncrChain;
      if (colName === 'qms_capas') return capaChain;
      return createQueryChain([]);
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: mockCollection,
        })),
      })),
    });
  });

  it('returns 401 on unauthenticated request', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await GET(makeReq('http://localhost/api/qms/report?from=2026-01-01&to=2026-01-31'));
    expect(res.status).toBe(401);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('returns 403 and executes 0 queries when permission denied', async () => {
    mocks.qmsDenied.mockResolvedValue(
      NextResponse.json({ error: '품질 권한이 없습니다.' }, { status: 403 })
    );

    const res = await GET(makeReq('http://localhost/api/qms/report?from=2026-01-01&to=2026-01-31'));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('품질 권한이 없습니다.');
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
    expect(inspChain.get).not.toHaveBeenCalled();
  });

  it('returns 400 on range errors', async () => {
    // Missing params
    let res = await GET(makeReq('http://localhost/api/qms/report'));
    expect(res.status).toBe(400);

    // Invalid format
    res = await GET(makeReq('http://localhost/api/qms/report?from=invalid&to=2026-01-31'));
    expect(res.status).toBe(400);

    // Nonexistent date
    res = await GET(makeReq('http://localhost/api/qms/report?from=2026-02-30&to=2026-03-15'));
    expect(res.status).toBe(400);

    // from > to
    res = await GET(makeReq('http://localhost/api/qms/report?from=2026-03-01&to=2026-01-01'));
    expect(res.status).toBe(400);

    // > 366 days
    res = await GET(makeReq('http://localhost/api/qms/report?from=2024-01-01&to=2025-02-15'));
    expect(res.status).toBe(400);
  });

  it('returns truncated: true and truncatedCollections when count exceeds 2000', async () => {
    const fakeDocs = Array.from({ length: 2001 }, (_, i) => ({
      id: `insp-${i}`,
      data: () => ({
        judgment: 'PASS',
        inspected_at: '2026-01-15T00:00:00Z',
        inspection_type: 'IQC',
      }),
    }));
    inspChain.get.mockResolvedValue({ docs: fakeDocs });

    const res = await GET(makeReq('http://localhost/api/qms/report?from=2026-01-01&to=2026-01-31'));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.truncated).toBe(true);
    expect(body.truncatedCollections).toEqual(['qms_inspection_results']);
    expect(body.inspections.total).toBe(2000);
  });

  it('returns proper 200 report structure on valid request', async () => {
    inspChain.get.mockResolvedValue({
      docs: [
        {
          id: 'i1',
          data: () => ({
            judgment: 'PASS',
            inspection_type: 'IQC',
            inspected_at: '2026-01-10T00:00:00Z',
          }),
        },
      ],
    });
    ncrChain.get.mockResolvedValue({
      docs: [
        {
          id: 'n1',
          data: () => ({
            stage: 'UNDER_REVIEW',
            created_at: '2026-01-12T00:00:00Z',
          }),
        },
      ],
    });
    capaChain.get.mockResolvedValue({
      docs: [
        {
          id: 'c1',
          data: () => ({
            stage: 'CLOSED',
            effectiveness_verified: true,
            created_at: '2026-01-15T00:00:00Z',
          }),
        },
      ],
    });

    const res = await GET(makeReq('http://localhost/api/qms/report?from=2026-01-01&to=2026-01-31'));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.from).toBe('2026-01-01');
    expect(body.to).toBe('2026-01-31');
    expect(body.truncated).toBe(false);
    expect(body.truncatedCollections).toEqual([]);
    expect(body.inspections.total).toBe(1);
    expect(body.inspections.pass).toBe(1);
    expect(body.inspections.fail).toBe(0);
    expect(body.inspections.passRate).toBe(100.0);
    expect(body.ncr.open).toBe(1);
    expect(body.capa.open).toBe(0);
    expect(body.capa.verified).toBe(1);
  });
});
