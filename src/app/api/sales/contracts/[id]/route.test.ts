import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkView: vi.fn(),
  checkWrite: vi.fn(),
  readBranchSwitch: vi.fn(),
  canSeeDoc: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: m.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: m.checkWrite }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: m.checkView }));
vi.mock('@/lib/branch/serverScope', () => ({ readBranchSwitch: m.readBranchSwitch }));
vi.mock('@/lib/branch/branchScope', () => ({
  canSeeDoc: m.canSeeDoc,
  HQ_BRANCH_UID: 'HQ',
  normalizeBranchValue: (v: any) => v || null,
}));

let writesCount = 0;
const store = new Map<string, any>();

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (col: string) => ({
      doc: (docId: string) => {
        const p = `${col}/${docId}`;
        return {
          id: docId,
          path: p,
          get: vi.fn(async () => ({
            exists: store.has(p),
            data: () => store.get(p),
            id: docId,
          })),
          collection: (sub: string) => ({
            doc: (subId: string) => {
              const sp = `${p}/${sub}/${subId}`;
              return {
                id: subId,
                path: sp,
                get: vi.fn(async () => ({
                  exists: store.has(sp),
                  data: () => store.get(sp),
                  id: subId,
                })),
              };
            },
          }),
        };
      },
    }),
    getAll: vi.fn(async (...refs: any[]) =>
      refs.map(r => ({
        exists: store.has(r.path),
        data: () => store.get(r.path),
        id: r.id,
      }))
    ),
  }),
}));

import { GET } from './route';

describe('GET /api/sales/contracts/[id] — 계약 상세 및 price_status 판정', () => {
  const getReq = () => new NextRequest('http://x/api/sales/contracts/SC1', { method: 'GET' });

  beforeEach(() => {
    vi.clearAllMocks();
    store.clear();
    writesCount = 0;
    m.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u1',
      userData: { company_code: 'CC1', role: 'staff' },
    });
    m.checkView.mockResolvedValue(true);
    m.checkWrite.mockResolvedValue(false);
    m.readBranchSwitch.mockResolvedValue(false);
    m.canSeeDoc.mockReturnValue(true);

    store.set('Companies/CC1/SalesContracts/SC1', {
      contract_no: 'SC-202610-0001',
      valid_from: '2026-10-01',
      valid_to: '2026-10-31',
      status: 'ACTIVE',
      lines: [
        { line_no: 1, item_name: '볼트', price_doc_id: 'PD1', price_version: 1 },
        { line_no: 2, item_name: '너트', price_doc_id: 'PD2', price_version: 99 },
      ],
    });

    store.set('Companies/CC1/ClientPrices/PD1', {
      periods: [{ version: 1, contract_id: 'SC1', valid_from: '2026-10-01', valid_to: '2026-10-31' }],
    });
  });

  it('잘못된 id 형식 404 CONTRACT_NOT_FOUND·쓰기 0회', async () => {
    const res = await GET(getReq(), { params: Promise.resolve({ id: 'bad!id@chars' }) });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.code).toBe('CONTRACT_NOT_FOUND');
    expect(writesCount).toBe(0);
  });

  it('계약 없음 404 CONTRACT_NOT_FOUND·쓰기 0회', async () => {
    const res = await GET(getReq(), { params: Promise.resolve({ id: 'NON_EXISTENT' }) });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.code).toBe('CONTRACT_NOT_FOUND');
    expect(writesCount).toBe(0);
  });

  it('지점 범위 밖 403 CONTRACT_FORBIDDEN·쓰기 0회', async () => {
    m.canSeeDoc.mockReturnValue(false);
    const res = await GET(getReq(), { params: Promise.resolve({ id: 'SC1' }) });
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.code).toBe('CONTRACT_FORBIDDEN');
    expect(writesCount).toBe(0);
  });

  it('성공 시 전체 필드 + 줄마다 price_status OK / MISSING 판정·쓰기 0회', async () => {
    const res = await GET(getReq(), { params: Promise.resolve({ id: 'SC1' }) });
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.id).toBe('SC1');
    expect(data.contract_no).toBe('SC-202610-0001');
    expect(data.lines).toHaveLength(2);
    expect(data.lines[0].price_status).toBe('OK');
    expect(data.lines[1].price_status).toBe('MISSING');
    expect(writesCount).toBe(0);
  });
});
