import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { kstDateStringAfterDays } from '@/lib/kst';

const m = vi.hoisted(() => ({
  verifyUser: vi.fn(), checkView: vi.fn(), checkWrite: vi.fn(), items: vi.fn(),
  readBranchSwitch: vi.fn(), canSeeDoc: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: m.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: m.checkWrite }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: m.checkView }));
vi.mock('@/lib/inventory/companyItems', () => ({ listCompanyItems: m.items }));
vi.mock('@/lib/branch/serverScope', () => ({ readBranchSwitch: m.readBranchSwitch }));
vi.mock('@/lib/branch/branchScope', () => ({ canSeeDoc: m.canSeeDoc, HQ_BRANCH_UID: 'HQ', normalizeBranchValue: (v: any) => v || null }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' } }));

let writesCount = 0;
const mockStore = new Map<string, any>();

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (col: string) => ({
      doc: (docId: string) => {
        const p = `${col}/${docId}`;
        return {
          id: docId, path: p,
          get: vi.fn().mockImplementation(async () => ({ exists: mockStore.has(p), data: () => mockStore.get(p), id: docId })),
          set: vi.fn().mockImplementation(async (d: any) => { writesCount++; mockStore.set(p, d); }),
          update: vi.fn().mockImplementation(async (d: any) => { writesCount++; mockStore.set(p, { ...(mockStore.get(p) || {}), ...d }); }),
          delete: vi.fn().mockImplementation(async () => { writesCount++; mockStore.delete(p); }),
          collection: (sub: string) => ({
            doc: (subId: string) => {
              const sp = `${p}/${sub}/${subId}`;
              return {
                id: subId, path: sp,
                get: vi.fn().mockImplementation(async () => ({ exists: mockStore.has(sp), data: () => mockStore.get(sp), id: subId })),
                set: vi.fn().mockImplementation(async (d: any) => { writesCount++; mockStore.set(sp, d); }),
                update: vi.fn().mockImplementation(async (d: any) => { writesCount++; mockStore.set(sp, { ...(mockStore.get(sp) || {}), ...d }); }),
                delete: vi.fn().mockImplementation(async () => { writesCount++; mockStore.delete(sp); }),
              };
            },
          }),
        };
      },
    }),
  }),
}));

import { POST } from './route';

const authUser = (role = 'staff') => ({ status: 200, uid: 'u1', userData: { company_code: 'CC1', role } });
const post = (body: unknown) => POST(new NextRequest('http://x/api/sales/contracts/preview', { method: 'POST', body: JSON.stringify(body) }));
const validBody = { quotation_id: 'Q1', valid_from: kstDateStringAfterDays(5), valid_to: kstDateStringAfterDays(369) };

describe('POST /api/sales/contracts/preview — 권한·입력 검증 및 쓰기 0회 단언', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
    writesCount = 0;
    m.verifyUser.mockResolvedValue(authUser());
    m.checkView.mockResolvedValue(true);
    m.checkWrite.mockResolvedValue(true);
    m.readBranchSwitch.mockResolvedValue(false);
    m.canSeeDoc.mockReturnValue(true);
    m.items.mockResolvedValue([{ id: 'ITEM_1', data: { sku_code: 'SKU_1', item_name: '볼트', spec: 'M4' } }]);

    mockStore.set('Companies/CC1/Clients/C1', { client_name: '고객사', status: 'ACTIVE' });
    mockStore.set('Companies/CC1/Quotations/Q1', {
      client_id: 'C1', quotation_no: 'QT-1', items: [{ line_no: 1, item_id: 'ITEM_1', unit_price: 1000 }],
    });
  });

  it('§8-10 canWriteSales 만 있고 canApproveOrders 없으면 403 CONTRACT_FORBIDDEN·쓰기 0회', async () => {
    m.checkWrite.mockImplementation(async (_u, _c, key) => key === 'canWriteSales');
    const res = await post(validBody);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.code).toBe('CONTRACT_FORBIDDEN');
    expect(writesCount).toBe(0);
  });

  it('§8-10 조회 권한만 있으면 미리보기 403 CONTRACT_FORBIDDEN·쓰기 0회', async () => {
    m.checkWrite.mockResolvedValue(false);
    const res = await post(validBody);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.code).toBe('CONTRACT_FORBIDDEN');
    expect(writesCount).toBe(0);
  });

  it('§8-10 지점 격리 켠 회사 다른 지점 견적 403 CONTRACT_FORBIDDEN·쓰기 0회', async () => {
    m.readBranchSwitch.mockResolvedValue(true);
    m.canSeeDoc.mockReturnValue(false);
    const res = await post(validBody);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.code).toBe('CONTRACT_FORBIDDEN');
    expect(writesCount).toBe(0);
  });

  it('§8-11 시작일 어제 400 START_IN_PAST·쓰기 0회', async () => {
    const res = await post({ ...validBody, valid_from: '2020-01-01' });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('START_IN_PAST');
    expect(writesCount).toBe(0);
  });

  it('§8-11 종료<시작 400 INVALID_PERIOD·쓰기 0회', async () => {
    const res = await post({ ...validBody, valid_from: kstDateStringAfterDays(370), valid_to: kstDateStringAfterDays(4) });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_PERIOD');
    expect(writesCount).toBe(0);
  });

  it('§8-11 3651일 400 PERIOD_TOO_LONG·쓰기 0회', async () => {
    const res = await post({ ...validBody, valid_from: kstDateStringAfterDays(5), valid_to: kstDateStringAfterDays(5 + 3660) });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('PERIOD_TOO_LONG');
    expect(writesCount).toBe(0);
  });

  it('§8-11 본문 모르는 키(company_code 등) 400 INVALID_INPUT·쓰기 0회', async () => {
    const res = await post({ ...validBody, unknown_key: 'hacker' });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');

    const res2 = await post({ ...validBody, company_code: 'CC2' });
    expect(res2.status).toBe(400);
    expect((await res2.json()).code).toBe('INVALID_INPUT');
    expect(writesCount).toBe(0);
  });

  it('성공 시 200 반환 및 모든 경우에 DB 쓰기 0회 단언', async () => {
    const res = await post(validBody);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.can_confirm).toBe(true);
    expect(data.plan_hash).toBeDefined();
    expect(data.lines.length).toBe(1);
    expect(writesCount).toBe(0);
  });
});
