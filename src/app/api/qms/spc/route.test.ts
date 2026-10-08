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
    limit: vi.fn().mockReturnThis(),
    get: vi.fn().mockResolvedValue({ docs }),
  };
  return chain;
}

describe('GET /api/qms/spc', () => {
  let queryChain: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: mockUserData, uid: 'user-1' });
    mocks.qmsDenied.mockResolvedValue(null);

    queryChain = createQueryChain([]);
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => queryChain),
        })),
      })),
    });
  });

  it('returns 401 when not authenticated', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await GET(makeReq('http://localhost/api/qms/spc?specId=s1&itemNo=1'));
    expect(res.status).toBe(401);
  });

  it('returns 403 and executes 0 queries when permission denied', async () => {
    mocks.qmsDenied.mockResolvedValue(
      NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    );
    const res = await GET(makeReq('http://localhost/api/qms/spc?specId=s1&itemNo=1'));
    expect(res.status).toBe(403);
    expect(queryChain.get).not.toHaveBeenCalled();
  });

  it('returns 400 when specId is missing', async () => {
    const res = await GET(makeReq('http://localhost/api/qms/spc?itemNo=1'));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
  });

  it('returns 400 when itemNo is invalid', async () => {
    const res = await GET(makeReq('http://localhost/api/qms/spc?specId=s1&itemNo=abc'));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
  });

  it('returns truncated=true when query returns 201 documents', async () => {
    const dummyDocs = Array.from({ length: 201 }, (_, i) => ({
      id: `doc-${i}`,
      data: () => ({
        spec_id: 's1',
        inspected_at: '2026-10-01T10:00:00Z',
        item_summary: [{ item_no: 1, name: '치수', n: 5, mean: 10, min: 9, max: 11, judgment: 'PASS' }],
      }),
    }));
    queryChain.get.mockResolvedValue({ docs: dummyDocs });

    const res = await GET(makeReq('http://localhost/api/qms/spc?specId=s1&itemNo=1'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.truncated).toBe(true);
    expect(data.points.length).toBe(200);
  });

  it('filters data by KST date range in memory', async () => {
    const dummyDocs = [
      {
        id: 'doc-early',
        data: () => ({
          spec_id: 's1',
          inspected_at: '2026-09-30T10:00:00Z',
          item_summary: [{ item_no: 1, name: '치수', n: 5, mean: 10, min: 9, max: 11, judgment: 'PASS' }],
        }),
      },
      {
        id: 'doc-in-range',
        data: () => ({
          spec_id: 's1',
          inspected_at: '2026-10-02T10:00:00Z',
          item_summary: [{ item_no: 1, name: '치수', n: 5, mean: 10, min: 9, max: 11, judgment: 'PASS' }],
        }),
      },
      {
        id: 'doc-late',
        data: () => ({
          spec_id: 's1',
          inspected_at: '2026-10-10T10:00:00Z',
          item_summary: [{ item_no: 1, name: '치수', n: 5, mean: 10, min: 9, max: 11, judgment: 'PASS' }],
        }),
      },
    ];
    queryChain.get.mockResolvedValue({ docs: dummyDocs });

    const res = await GET(makeReq('http://localhost/api/qms/spc?specId=s1&itemNo=1&from=2026-10-01&to=2026-10-05'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.points.length).toBe(1);
    expect(data.points[0].id).toBe('doc-in-range');
  });
});
