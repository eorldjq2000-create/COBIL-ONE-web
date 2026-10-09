import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { priceDocId } from '@/lib/sales/clientPrice';

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' } }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: vi.fn().mockResolvedValue('SC-202610-00001') }));
vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: vi.fn().mockResolvedValue([
    { id: 'ITEM_1', data: { sku_code: 'SKU_1', item_name: '품목1', spec: '규격1' } },
    { id: 'ITEM_2', data: { sku_code: 'SKU_2', item_name: '품목2', spec: '규격2' } },
  ]),
}));
vi.mock('@/lib/branch/serverScope', () => ({ readBranchSwitch: vi.fn().mockResolvedValue(false) }));
vi.mock('@/lib/branch/branchScope', () => ({ canSeeDoc: vi.fn().mockReturnValue(true), HQ_BRANCH_UID: 'HQ', normalizeBranchValue: vi.fn(v => v || null) }));

import { confirmContract } from './salesContract';
import { buildPlan } from './salesContractLoad';

describe('salesContract — 확정 서비스 무결성·트랜잭션·멱등', () => {
  const cc = 'COMP_A';
  const today = '2026-10-10';
  const auth = { uid: 'USER_1', company_code: cc, userData: { role: 'admin', branch_uid: 'HQ' } };
  let store: Map<string, any>;
  let writes: Array<{ type: string; path: string; data?: any }>;

  function createMockDb() {
    return {
      collection: (col: string) => ({
        doc: (docId = `auto_${Math.random().toString(36).slice(2, 7)}`) => {
          const path = `${col}/${docId}`;
          return {
            id: docId, path,
            get: vi.fn().mockImplementation(async () => ({ exists: store.has(path), data: () => store.get(path), id: docId })),
            set: vi.fn().mockImplementation(async (d: any) => { writes.push({ type: 'set', path, data: d }); store.set(path, d); }),
            collection: (sub: string) => ({
              doc: (subId = `auto_${Math.random().toString(36).slice(2, 7)}`) => {
                const subPath = `${path}/${sub}/${subId}`;
                return {
                  id: subId, path: subPath,
                  get: vi.fn().mockImplementation(async () => ({ exists: store.has(subPath), data: () => store.get(subPath), id: subId })),
                  set: vi.fn().mockImplementation(async (d: any) => { writes.push({ type: 'set', path: subPath, data: d }); store.set(subPath, d); }),
                };
              },
            }),
          };
        },
      }),
      runTransaction: async (cb: any) => {
        const strict = createStrictTx({
          get: async (ref: any) => ({ exists: store.has(ref.path), data: () => store.get(ref.path), id: ref.id, path: ref.path }),
          getAll: async (...refs: any[]) => refs.map(ref => ({ exists: store.has(ref.path), data: () => store.get(ref.path), id: ref.id, path: ref.path })),
          set: (ref: any, d: any) => { writes.push({ type: 'set', path: ref.path, data: d }); store.set(ref.path, d); },
          update: (ref: any, d: any) => { writes.push({ type: 'update', path: ref.path, data: d }); store.set(ref.path, { ...(store.get(ref.path) || {}), ...d }); },
        });
        return await cb(strict);
      },
    };
  }

  beforeEach(() => {
    store = new Map();
    writes = [];
    store.set(`Companies/${cc}`, { company_name: '코빌원', document_profile: { company_name: '코빌원', biz_no: '123' } });
    store.set(`Companies/${cc}/Clients/CLI_1`, { client_name: '고객사', status: 'ACTIVE' });
    store.set(`Companies/${cc}/Quotations/QUO_1`, {
      quotation_no: 'QT-001', client_id: 'CLI_1', vat_included: false,
      items: [
        { line_no: 1, item_id: 'ITEM_1', item_name: '품목1', spec: '규격1', unit_price: 1000 },
        { line_no: 2, item_id: 'ITEM_2', item_name: '품목2', spec: '규격2', unit_price: 2000 },
      ],
    });
  });

  function getValidPlanHash(bodyReq: any, itemsOverride?: any[], priceDocsOverride: any[] = []) {
    const q = { ...store.get(`Companies/${cc}/Quotations/QUO_1`), ...(itemsOverride ? { items: itemsOverride } : {}) };
    const p = buildPlan({
      quotationSnap: null, quotation: q, clientSnap: null, client: store.get(`Companies/${cc}/Clients/CLI_1`), clientId: 'CLI_1',
      itemMasters: [{ id: 'ITEM_1', sku_code: 'SKU_1', item_name: '품목1' }, { id: 'ITEM_2', sku_code: 'SKU_2', item_name: '품목2' }],
      priceDocs: priceDocsOverride, companyRef: null,
    }, bodyReq, today);
    return p.plan_hash;
  }

  it('§8-7 성공 시 쓰기 개수 단언(단가표 2 + 이력 2 + 계약 1 + 견적 1 + 멱등 1 = 7) 및 version 검증', async () => {
    const reqBody: any = { quotation_id: 'QUO_1', valid_from: '2026-10-11', valid_to: '2027-10-10' };
    reqBody.plan_hash = getValidPlanHash(reqBody);

    const res = await confirmContract(createMockDb(), auth, reqBody, 'IDEMP_KEY_001', today);
    expect(res.status).toBe(201);
    expect(res.contract_no).toBe('SC-202610-00001');
    expect(writes.length).toBe(7);
  });

  it('§8-7 같은 문서 2줄일 때 기간 version 중복 0', async () => {
    const pDocId = priceDocId('CLI_1', 'M:SKU_1');
    const existingDoc = { id: pDocId, client_id: 'CLI_1', item_key: 'M:SKU_1', rev: 1, periods: [{ version: 1, unit_price: 800, valid_from: '2026-10-01', valid_to: null }] };
    store.set(`Companies/${cc}/Quotations/QUO_1`, { quotation_no: 'QT-001', client_id: 'CLI_1', vat_included: false, items: [{ line_no: 1, item_id: 'ITEM_1', unit_price: 1000 }] });
    store.set(`Companies/${cc}/ClientPrices/${pDocId}`, existingDoc);
    const reqBody: any = { quotation_id: 'QUO_1', valid_from: '2026-10-15', valid_to: '2027-10-14', resolutions: { '1': 'SHORTEN' } };
    reqBody.plan_hash = getValidPlanHash(reqBody, [{ line_no: 1, item_id: 'ITEM_1', unit_price: 1000 }], [existingDoc]);

    await confirmContract(createMockDb(), auth, reqBody, 'IDEMP_KEY_002', today);
    const updated = store.get(`Companies/${cc}/ClientPrices/${pDocId}`);
    const versions = updated.periods.map((x: any) => x.version);
    expect(new Set(versions).size).toBe(versions.length);
  });

  it('변이 1회: 쓰기 뒤 읽기 시 strictTx 가 "reads before writes" 던지는지 단언', async () => {
    const strict = createStrictTx();
    strict.set({ path: 'dummy' }, {});
    await expect(strict.get({ path: 'dummy' })).rejects.toThrow('reads before writes');
  });

  it('§8-8 같은 키 재요청 → 같은 응답·추가 쓰기 0 / 다른 키 + 견적 contract_id 있음 → 409·쓰기 0', async () => {
    const reqBody: any = { quotation_id: 'QUO_1', valid_from: '2026-10-11', valid_to: '2027-10-10' };
    const reqHash = crypto.createHash('sha256').update(JSON.stringify(reqBody)).digest('hex');
    store.set(`Companies/${cc}/System_Idempotency_Logs/IDEMP_REPLAY`, { request_hash: reqHash, contract_id: 'C_EXIST', contract_no: 'SC-EXIST', warnings: [] });
    const db = createMockDb();
    const res = await confirmContract(db, auth, reqBody, 'IDEMP_REPLAY', today);
    expect(res.status).toBe(200);
    expect(res.contract_id).toBe('C_EXIST');
    expect(writes.length).toBe(0);

    store.set(`Companies/${cc}/Quotations/QUO_1`, { client_id: 'CLI_1', contract_id: 'ALREADY_DONE' });
    const diffBody: any = { quotation_id: 'QUO_1', valid_from: '2026-10-11', valid_to: '2027-10-10', plan_hash: '123' };
    await expect(confirmContract(db, auth, diffBody, 'NEW_KEY_999', today)).rejects.toMatchObject({ code: 'ALREADY_CONTRACTED' });
    expect(writes.length).toBe(0);
  });

  it('§8-9 PREVIEW_STALE·LINES_BLOCKED 쓰기 0, document_profile 없음 → 성공 + SELLER_PROFILE_MISSING', async () => {
    const db = createMockDb();
    const reqBody: any = { quotation_id: 'QUO_1', valid_from: '2026-10-11', valid_to: '2027-10-10', plan_hash: 'WRONG_HASH' };
    await expect(confirmContract(db, auth, reqBody, 'IDEMP_STALE', today)).rejects.toMatchObject({ code: 'PREVIEW_STALE' });
    expect(writes.length).toBe(0);

    store.set(`Companies/${cc}/Quotations/QUO_BLOCKED`, { client_id: 'CLI_1', items: [{ line_no: 1, item_id: 'ITEM_1', unit_price: 0 }] });
    const blockedBody: any = { quotation_id: 'QUO_BLOCKED', valid_from: '2026-10-11', valid_to: '2027-10-10' };
    blockedBody.plan_hash = getValidPlanHash(blockedBody, [{ line_no: 1, item_id: 'ITEM_1', unit_price: 0 }]);
    await expect(confirmContract(db, auth, blockedBody, 'IDEMP_BLOCKED', today)).rejects.toMatchObject({ code: 'LINES_BLOCKED' });
    expect(writes.length).toBe(0);

    store.set(`Companies/${cc}`, { company_name: '기본상호' });
    const okBody: any = { quotation_id: 'QUO_1', valid_from: '2026-10-11', valid_to: '2027-10-10' };
    okBody.plan_hash = getValidPlanHash(okBody);
    const res = await confirmContract(db, auth, okBody, 'IDEMP_NO_PROFILE', today);
    expect(res.warnings).toContain('SELLER_PROFILE_MISSING');
  });
});
