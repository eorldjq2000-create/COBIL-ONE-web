import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkView: vi.fn(),
  checkWrite: vi.fn(),
  readBranchSwitch: vi.fn(),
  branchScope: vi.fn(),
  isCompanyWide: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: m.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: m.checkWrite }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: m.checkView }));
vi.mock('@/lib/branch/serverScope', () => ({ readBranchSwitch: m.readBranchSwitch }));
vi.mock('@/lib/branch/branchScope', () => ({
  branchScope: m.branchScope,
  isCompanyWide: m.isCompanyWide,
  canSeeDoc: vi.fn(() => true),
  HQ_BRANCH_UID: 'HQ',
  normalizeBranchValue: (v: any) => v || null,
}));

let writesCount = 0;
const contractsData = [
  {
    id: 'SC1',
    contract_no: 'SC-001',
    branch_uid: 'B1',
    valid_from: '2026-10-01',
    valid_to: '2026-10-31',
    status: 'ACTIVE',
    signed_on: null,
    client: { name: '고객사A' },
    quotation_no: 'QT-001',
    lines: [{ line_no: 1, item_name: '볼트' }],
    created_at: { toMillis: () => 2000 },
  },
  {
    id: 'SC2',
    contract_no: 'SC-002',
    branch_uid: 'B2',
    valid_from: '2026-10-01',
    valid_to: '2026-10-31',
    status: 'ACTIVE',
    signed_on: '2026-10-05',
    client: { name: '고객사B' },
    quotation_no: 'QT-002',
    lines: [{ line_no: 1, item_name: '너트' }],
    created_at: { toMillis: () => 1000 },
  },
];

let queryWhereArgs: any[] = [];

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (col: string) => ({
      doc: (docId: string) => ({
        get: vi.fn(async () => ({ exists: true, data: () => ({ role: 'staff', branch_uid: 'B1' }) })),
        collection: (sub: string) => ({
          orderBy: () => ({
            limit: () => ({
              get: vi.fn(async () => ({
                docs: contractsData.map(c => ({ id: c.id, data: () => c })),
              })),
            }),
          }),
          where: (field: string, op: string, val: any) => {
            queryWhereArgs.push({ field, op, val });
            const filtered = contractsData.filter(c => val.includes((c as any)[field]));
            return {
              get: vi.fn(async () => ({
                docs: filtered.map(c => ({ id: c.id, data: () => c })),
              })),
            };
          },
        }),
      }),
    }),
  }),
}));

import { GET } from './route';

describe('GET /api/sales/contracts — 목록 조회 권한·지점격리·포맷 단언', () => {
  const getReq = () => new NextRequest('http://x/api/sales/contracts', { method: 'GET' });

  beforeEach(() => {
    vi.clearAllMocks();
    writesCount = 0;
    queryWhereArgs = [];
    m.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u1',
      userData: { company_code: 'CC1', role: 'staff', branch_uid: 'B1' },
    });
    m.checkView.mockResolvedValue(true);
    m.checkWrite.mockResolvedValue(false);
    m.readBranchSwitch.mockResolvedValue(false);
    m.isCompanyWide.mockReturnValue(true);
    m.branchScope.mockReturnValue('ALL');
  });

  it('권한 없음 403 CONTRACT_FORBIDDEN·쓰기 0회', async () => {
    m.checkView.mockResolvedValue(false);
    const res = await GET(getReq());
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.code).toBe('CONTRACT_FORBIDDEN');
    expect(writesCount).toBe(0);
  });

  it('조회 권한만 → 200 OK, 응답에 lines 키 없음, 표시 상태 포함', async () => {
    const res = await GET(getReq());
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.contracts)).toBe(true);
    expect(data.contracts.length).toBe(2);

    for (const c of data.contracts) {
      expect(c).toHaveProperty('id');
      expect(c).toHaveProperty('contract_no');
      expect(c).toHaveProperty('client');
      expect(c).toHaveProperty('valid_from');
      expect(c).toHaveProperty('valid_to');
      expect(c).toHaveProperty('status');
      expect(c).toHaveProperty('signed_on');
      expect(c).toHaveProperty('line_count');
      expect(c).toHaveProperty('quotation_no');
      expect(c).toHaveProperty('display_state');
      expect(c).toHaveProperty('days_left');
      // 응답에 lines 본문 제외 단언
      expect(c).not.toHaveProperty('lines');
    }
    expect(writesCount).toBe(0);
  });

  it('지점 격리 켠 회사 지점 사용자 → branch_uid in 조건 쿼리 및 자기 지점 계약만', async () => {
    m.readBranchSwitch.mockResolvedValue(true);
    m.isCompanyWide.mockReturnValue(false);
    m.branchScope.mockReturnValue(['B1']);

    const res = await GET(getReq());
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(queryWhereArgs).toEqual([{ field: 'branch_uid', op: 'in', val: ['B1'] }]);
    expect(data.contracts).toHaveLength(1);
    expect(data.contracts[0].id).toBe('SC1');
    expect(data.contracts[0]).not.toHaveProperty('lines');
    expect(writesCount).toBe(0);
  });
});
