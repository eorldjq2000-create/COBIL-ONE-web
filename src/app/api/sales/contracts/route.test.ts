import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { toKstDateString, kstDateStringAfterDays } from '@/lib/kst';

const m = vi.hoisted(() => ({
  verifyUser: vi.fn(), checkView: vi.fn(), checkWrite: vi.fn(), items: vi.fn(),
  readBranchSwitch: vi.fn(), canSeeDoc: vi.fn(), generateDoc: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: m.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: m.checkWrite }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: m.checkView }));
vi.mock('@/lib/inventory/companyItems', () => ({ listCompanyItems: m.items }));
vi.mock('@/lib/branch/serverScope', () => ({ readBranchSwitch: m.readBranchSwitch }));
vi.mock('@/lib/branch/branchScope', () => ({ canSeeDoc: m.canSeeDoc, HQ_BRANCH_UID: 'HQ', normalizeBranchValue: (v: any) => v || null }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: m.generateDoc }));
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
    runTransaction: async (cb: any) => {
      const tx = {
        get: async (ref: any) => ({ exists: mockStore.has(ref.path), data: () => mockStore.get(ref.path), id: ref.id, path: ref.path }),
        getAll: async (...refs: any[]) => refs.map(r => ({ exists: mockStore.has(r.path), data: () => mockStore.get(r.path), id: r.id, path: r.path })),
        set: (ref: any, d: any) => { writesCount++; mockStore.set(ref.path, d); },
        update: (ref: any, d: any) => { writesCount++; mockStore.set(ref.path, { ...(mockStore.get(ref.path) || {}), ...d }); },
      };
      return await cb(tx);
    },
  }),
}));

import { POST } from './route';
import { buildPlan } from '@/services/sales/salesContractLoad';

const authUser = (role = 'staff') => ({ status: 200, uid: 'u1', userData: { company_code: 'CC1', role } });
const post = (body: unknown, idempKey?: string) => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idempKey) headers['Idempotency-Key'] = idempKey;
  return POST(new NextRequest('http://x/api/sales/contracts', { method: 'POST', body: JSON.stringify(body), headers }));
};

describe('POST /api/sales/contracts — 확정 라우트 권한·헤더·유효성·쓰기 단언', () => {
  const today = toKstDateString();
  const dummyHash = 'a'.repeat(64);

  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
    writesCount = 0;
    m.verifyUser.mockResolvedValue(authUser());
    m.checkView.mockResolvedValue(true);
    m.checkWrite.mockResolvedValue(true);
    m.readBranchSwitch.mockResolvedValue(false);
    m.canSeeDoc.mockReturnValue(true);
    m.generateDoc.mockResolvedValue('SC-202610-00001');
    m.items.mockResolvedValue([{ id: 'ITEM_1', data: { sku_code: 'SKU_1', item_name: '볼트', spec: 'M4' } }]);

    mockStore.set('Companies/CC1', { company_name: '코빌원', document_profile: { company_name: '코빌원', biz_no: '123' } });
    mockStore.set('Companies/CC1/Clients/C1', { client_name: '고객사', status: 'ACTIVE' });
    mockStore.set('Companies/CC1/Quotations/Q1', {
      client_id: 'C1', quotation_no: 'QT-1', items: [{ line_no: 1, item_id: 'ITEM_1', unit_price: 1000 }],
    });
  });

  function getValidPlanHash(reqBody: any) {
    const p = buildPlan({
      quotationSnap: null, quotation: mockStore.get('Companies/CC1/Quotations/Q1'), clientSnap: null,
      client: mockStore.get('Companies/CC1/Clients/C1'), clientId: 'C1',
      itemMasters: [{ id: 'ITEM_1', sku_code: 'SKU_1', item_name: '볼트', spec: 'M4' }],
      priceDocs: [], companyRef: null,
    }, reqBody, today);
    return p.plan_hash;
  }

  it('§8-11 Idempotency-Key 없음 400 IDEMPOTENCY_KEY_REQUIRED·쓰기 0회', async () => {
    const res = await post({ quotation_id: 'Q1' });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect(writesCount).toBe(0);
  });

  it('§8-10 canWriteSales 만 있고 canApproveOrders 없으면 403 CONTRACT_FORBIDDEN·쓰기 0회', async () => {
    m.checkWrite.mockImplementation(async (_u, _c, key) => key === 'canWriteSales');
    const res = await post({ quotation_id: 'Q1', valid_from: kstDateStringAfterDays(5), valid_to: kstDateStringAfterDays(369), plan_hash: dummyHash }, 'KEY_VALID_01');
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('CONTRACT_FORBIDDEN');
    expect(writesCount).toBe(0);
  });

  it('§8-10 조회 권한만 있으면 확정 403 CONTRACT_FORBIDDEN·쓰기 0회', async () => {
    m.checkWrite.mockResolvedValue(false);
    const res = await post({ quotation_id: 'Q1', valid_from: kstDateStringAfterDays(5), valid_to: kstDateStringAfterDays(369), plan_hash: dummyHash }, 'KEY_VALID_02');
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('CONTRACT_FORBIDDEN');
    expect(writesCount).toBe(0);
  });

  it('§8-10 지점 격리 켠 회사 다른 지점 견적 403 CONTRACT_FORBIDDEN·쓰기 0회', async () => {
    m.readBranchSwitch.mockResolvedValue(true);
    m.canSeeDoc.mockReturnValue(false);
    const valid: any = { quotation_id: 'Q1', valid_from: kstDateStringAfterDays(5), valid_to: kstDateStringAfterDays(369) };
    valid.plan_hash = getValidPlanHash(valid);
    const res = await post(valid, 'KEY_VALID_03');
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('CONTRACT_FORBIDDEN');
    expect(writesCount).toBe(0);
  });

  it('§8-11 시작일 어제 400 START_IN_PAST·쓰기 0회', async () => {
    const res = await post({ quotation_id: 'Q1', valid_from: '2020-01-01', valid_to: kstDateStringAfterDays(369), plan_hash: dummyHash }, 'KEY_VALID_04');
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('START_IN_PAST');
    expect(writesCount).toBe(0);
  });

  it('§8-11 종료<시작 400 INVALID_PERIOD·3651일 400 PERIOD_TOO_LONG·쓰기 0회', async () => {
    const res1 = await post({ quotation_id: 'Q1', valid_from: kstDateStringAfterDays(370), valid_to: kstDateStringAfterDays(4), plan_hash: dummyHash }, 'KEY_VALID_05');
    expect(res1.status).toBe(400);
    expect((await res1.json()).code).toBe('INVALID_PERIOD');

    const res2 = await post({ quotation_id: 'Q1', valid_from: kstDateStringAfterDays(5), valid_to: kstDateStringAfterDays(5 + 3660), plan_hash: dummyHash }, 'KEY_VALID_06');
    expect(res2.status).toBe(400);
    expect((await res2.json()).code).toBe('PERIOD_TOO_LONG');
    expect(writesCount).toBe(0);
  });

  it('§8-11 본문 모르는 키 400 INVALID_INPUT·쓰기 0회', async () => {
    const res = await post({ quotation_id: 'Q1', valid_from: kstDateStringAfterDays(5), valid_to: kstDateStringAfterDays(369), plan_hash: dummyHash, rogue: true }, 'KEY_VALID_07');
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('INVALID_INPUT');
    expect(writesCount).toBe(0);
  });

  it('확정 성공 시 201 및 멱등 재요청 200 같은 본문', async () => {
    const valid: any = { quotation_id: 'Q1', valid_from: kstDateStringAfterDays(5), valid_to: kstDateStringAfterDays(369) };
    valid.plan_hash = getValidPlanHash(valid);

    const res = await post(valid, 'KEY_SUCCESS_01');
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.contract_no).toBe('SC-202610-00001');

    const res2 = await post(valid, 'KEY_SUCCESS_01');
    expect(res2.status).toBe(200);
    const data2 = await res2.json();
    expect(data2.contract_id).toBe(data.contract_id);
    expect(data2.contract_no).toBe(data.contract_no);
  });
});
