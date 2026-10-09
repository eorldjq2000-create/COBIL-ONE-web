import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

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

function createQueryChain(docs: any[] = []) {
  return {
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    get: vi.fn().mockResolvedValue({ docs }),
  };
}

describe('GET /api/qms/report branch scoping (QBR1)', () => {
  let inspChain: any;
  let ncrChain: any;
  let capaChain: any;
  let switchOn = true;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.qmsDenied.mockResolvedValue(null);
    switchOn = true;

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
      collection: vi.fn((col: string) => {
        if (col === 'Companies') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn(async () => ({
                exists: true,
                data: () => ({ branch_isolation: switchOn }),
              })),
              collection: mockCollection,
            })),
          };
        }
        return { doc: vi.fn(() => ({ collection: mockCollection })) };
      }),
    });
  });

  it('전사 사용자 + 파라미터 없음 → 전체 집계 및 branch_scope: ALL', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP-1', uid: 'admin-1', role: 'admin', branch_uid: 'HQ' },
    });

    inspChain.get.mockResolvedValue({
      docs: [
        { id: 'i1', data: () => ({ judgment: 'PASS', inspected_at: '2026-01-10T00:00:00Z', branch_uid: 'BR-A' }) },
        { id: 'i2', data: () => ({ judgment: 'PASS', inspected_at: '2026-01-11T00:00:00Z' }) }, // legacy unrecorded
      ],
    });

    const res = await GET(makeReq('http://localhost/api/qms/report?from=2026-01-01&to=2026-01-31'));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.branch_scope).toBe('ALL');
    expect(body.inspections.total).toBe(2);
    expect(body.unrecorded).toEqual({ inspections: 0, ncrs: 0, capas: 0 });
  });

  it('전사 사용자 + branches=BR-A → BR-A 만 집계, 지점 없는 건 unrecorded 로 집계', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP-1', uid: 'admin-1', role: 'admin', branch_uid: 'HQ' },
    });

    inspChain.get.mockResolvedValue({
      docs: [
        { id: 'i1', data: () => ({ judgment: 'PASS', inspected_at: '2026-01-10T00:00:00Z', branch_uid: 'BR-A' }) },
        { id: 'i2', data: () => ({ judgment: 'PASS', inspected_at: '2026-01-11T00:00:00Z' }) }, // legacy unrecorded
        { id: 'i3', data: () => ({ judgment: 'FAIL', inspected_at: '2026-01-12T00:00:00Z', branch_uid: 'BR-B' }) }, // other branch
      ],
    });

    ncrChain.get.mockResolvedValue({
      docs: [
        { id: 'n1', data: () => ({ stage: 'UNDER_REVIEW', created_at: '2026-01-10T00:00:00Z', branch_uid: 'BR-A' }) },
        { id: 'n2', data: () => ({ stage: 'UNDER_REVIEW', created_at: '2026-01-11T00:00:00Z' }) }, // unrecorded
      ],
    });

    capaChain.get.mockResolvedValue({
      docs: [
        { id: 'c1', data: () => ({ stage: 'CLOSED', effectiveness_verified: true, created_at: '2026-01-12T00:00:00Z', branch_uid: 'BR-B' }) },
      ],
    });

    const res = await GET(makeReq('http://localhost/api/qms/report?from=2026-01-01&to=2026-01-31&branches=BR-A'));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.branch_scope).toEqual(['BR-A']);
    expect(body.inspections.total).toBe(1);
    expect(body.ncr.open).toBe(1);
    expect(body.capa.open).toBe(0);
    expect(body.capa.verified).toBe(0);
    expect(body.unrecorded).toEqual({
      inspections: 1,
      ncrs: 1,
      capas: 0,
    });
  });

  it('지점 사용자 + branches=BR-B → 필터 없음(기존 동작 유지)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP-1', uid: 'user-b1', role: 'member', branch_uid: 'BR-A' },
    });

    inspChain.get.mockResolvedValue({
      docs: [
        { id: 'i1', data: () => ({ judgment: 'PASS', inspected_at: '2026-01-10T00:00:00Z', branch_uid: 'BR-A' }) },
        { id: 'i2', data: () => ({ judgment: 'PASS', inspected_at: '2026-01-11T00:00:00Z', branch_uid: 'BR-B' }) },
      ],
    });

    const res = await GET(makeReq('http://localhost/api/qms/report?from=2026-01-01&to=2026-01-31&branches=BR-B'));
    expect(res.status).toBe(200);
    const body = await res.json();

    // 지점 사용자에게는 branches 파라미터 필터가 적용되지 않음
    expect(body.branch_scope).toEqual(['BR-A', '공통']);
    expect(body.inspections.total).toBe(2);
    expect(body.unrecorded).toEqual({ inspections: 0, ncrs: 0, capas: 0 });
  });
});
