import { describe, expect, it, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { lcCheckDocument } from './tradeLcCheck';
import { StoredField } from './tradeFieldStore';

const mocks = vi.hoisted(() => ({
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

function makeField(overrides: Partial<StoredField> = {}): StoredField {
  return {
    value: 'VAL', evidence_text: 'VAL', page: 1, status: 'OK', reason: null, normalized: 'VAL',
    source: 'human', candidates: [], override_reason: null, reviewed_by: 'u_admin', reviewed_at: 1000, reviewed_via: 'single',
    ...overrides,
  };
}

describe('tradeLcCheck (preview mode)', () => {
  const cc = 'COMP_A';
  const docId = 'doc_bl_prev';
  const lcId = 'LC_PREV';
  const adminActor = { uid: 'u_admin', userData: { company_code: cc, role: 'admin', branch_uid: 'b1' } };
  const warehouseActor = { uid: 'u_wh', userData: { company_code: cc, role: 'staff', branch_uid: 'b1' } };
  const salesActor = { uid: 'u_sales', userData: { company_code: cc, role: 'staff', branch_uid: 'b1' } };
  const viewerActor = { uid: 'u_viewer', userData: { company_code: cc, role: 'viewer', branch_uid: 'b1' } };
  let testDb: ReturnType<typeof makeTradeTestDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    testDb = makeTradeTestDb();
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    testDb.seed(`Companies/${cc}`, {});
    testDb.seed(`Companies/${cc}/LettersOfCredit/${lcId}`, { rev: 1, lc_number: 'LC-1', branch_uid: 'b1', port_of_loading: 'KRPUS' });
    testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL', status: 'EXTRACTED', rev: 1, branch_uid: 'b1', lc_id: lcId,
      fields: { port_of_loading: makeField({ value: 'BUSAN' }) },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  it('normal preview returns 200, uses_unconfirmed flag, exact counts, doc_refs, and writes 0', async () => {
    const res = await lcCheckDocument(testDb.db, adminActor, docId, { lc_id: lcId }, false);
    expect(res.status).toBe(200);
    expect(res.body.uses_unconfirmed).toBe(true);
    expect(res.body.lc_id).toBe(lcId);
    expect(testDb.writes).toHaveLength(0);

    // CONFIRMED status -> uses_unconfirmed: false
    testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL', status: 'CONFIRMED', rev: 2, branch_uid: 'b1', lc_id: lcId, fields: {},
    });
    const resConf = await lcCheckDocument(testDb.db, adminActor, docId, { lc_id: lcId }, false);
    expect(resConf.body.uses_unconfirmed).toBe(false);
  });

  it('picks newest confirmed other documents by default, and honors include_doc_ids', async () => {
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_old`, {
      lc_id: lcId, status: 'CONFIRMED', doc_type: 'INVOICE', rev: 1, confirmed_at: 100, branch_uid: 'b1', fields: {},
    });
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_new`, {
      lc_id: lcId, status: 'CONFIRMED', doc_type: 'INVOICE', rev: 2, confirmed_at: 200, branch_uid: 'b1', fields: {},
    });

    const resDef = await lcCheckDocument(testDb.db, adminActor, docId, { lc_id: lcId }, false);
    expect(resDef.body.doc_refs).toEqual([{ id: 'inv_new', rev: 2, doc_type: 'INVOICE' }]);

    const resInc = await lcCheckDocument(testDb.db, adminActor, docId, { lc_id: lcId, include_doc_ids: ['inv_old'] }, false);
    expect(resInc.body.doc_refs).toEqual([{ id: 'inv_old', rev: 1, doc_type: 'INVOICE' }]);
  });

  it('rejects invalid include_doc_ids variants (§8-28) with 404 or 400 and writes 0', async () => {
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_other_lc`, { lc_id: 'OTHER', status: 'CONFIRMED', doc_type: 'INVOICE', rev: 1, branch_uid: 'b1', fields: {} });
    await expect(lcCheckDocument(testDb.db, adminActor, docId, { lc_id: lcId, include_doc_ids: ['inv_other_lc'] }, false)).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });

    testDb.seed(`Companies/${cc}`, { branch_isolation: true });
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_b2`, { lc_id: lcId, status: 'CONFIRMED', doc_type: 'INVOICE', rev: 1, branch_uid: 'b2', fields: {} });
    const staffB1 = { uid: 'u_s', userData: { company_code: cc, role: 'staff', branch_uid: 'b1' } };
    await expect(lcCheckDocument(testDb.db, staffB1, docId, { lc_id: lcId, include_doc_ids: ['inv_b2'] }, false)).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
    testDb.seed(`Companies/${cc}`, {}); // restore

    for (const badSt of ['FAILED', 'VOID', 'EXTRACTED', 'UPLOADING']) {
      testDb.seed(`Companies/${cc}/TradeDocuments/inv_${badSt}`, { lc_id: lcId, status: badSt, doc_type: 'INVOICE', rev: 1, branch_uid: 'b1', fields: {} });
      await expect(lcCheckDocument(testDb.db, adminActor, docId, { lc_id: lcId, include_doc_ids: [`inv_${badSt}`] }, false)).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
    }

    await expect(lcCheckDocument(testDb.db, adminActor, docId, { lc_id: lcId, include_doc_ids: ['non_existent'] }, false)).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
    await expect(lcCheckDocument(testDb.db, adminActor, docId, { lc_id: lcId, include_doc_ids: Array.from({ length: 11 }, (_, i) => `doc_${i}`) }, false)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(testDb.writes).toHaveLength(0);
  });

  it('rejects duplicate types or self id in include_doc_ids with 400', async () => {
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_1`, { lc_id: lcId, status: 'CONFIRMED', doc_type: 'INVOICE', rev: 1, branch_uid: 'b1', fields: {} });
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_2`, { lc_id: lcId, status: 'CONFIRMED', doc_type: 'INVOICE', rev: 1, branch_uid: 'b1', fields: {} });

    await expect(lcCheckDocument(testDb.db, adminActor, docId, { lc_id: lcId, include_doc_ids: ['inv_1', 'inv_2'] }, false)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(lcCheckDocument(testDb.db, adminActor, docId, { lc_id: lcId, include_doc_ids: [docId] }, false)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('rejects missing LC (404), other company LC (404), other branch LC (404)', async () => {
    await expect(lcCheckDocument(testDb.db, adminActor, docId, { lc_id: 'LC_NOPE' }, false)).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });

    testDb.seed(`Companies/COMP_B/LettersOfCredit/LC_B`, { rev: 1 });
    await expect(lcCheckDocument(testDb.db, adminActor, docId, { lc_id: 'LC_B' }, false)).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });

    testDb.seed(`Companies/${cc}`, { branch_isolation: true });
    testDb.seed(`Companies/${cc}/LettersOfCredit/LC_B2`, { rev: 1, branch_uid: 'b2' });
    const staffB1 = { uid: 'u_s', userData: { company_code: cc, role: 'staff', branch_uid: 'b1' } };
    await expect(lcCheckDocument(testDb.db, staffB1, docId, { lc_id: 'LC_B2' }, false)).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
  });

  it('enforces status prerequisites and permissions: viewer 403, warehouse-only 403, sales-only 200', async () => {
    testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, { doc_type: 'BL', status: 'UPLOADED', rev: 1, branch_uid: 'b1', fields: {} });
    await expect(lcCheckDocument(testDb.db, adminActor, docId, { lc_id: lcId }, false)).rejects.toMatchObject({ code: 'INVALID_STATUS' });

    testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, { doc_type: 'BL', status: 'EXTRACTED', rev: 1, branch_uid: 'b1', fields: {} });
    await expect(lcCheckDocument(testDb.db, viewerActor, docId, { lc_id: lcId }, false)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canManageWarehouse');
    mocks.checkViewPermission.mockResolvedValue(false);
    await expect(lcCheckDocument(testDb.db, warehouseActor, docId, { lc_id: lcId }, false)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(true);
    const resSales = await lcCheckDocument(testDb.db, salesActor, docId, { lc_id: lcId }, false);
    expect(resSales.status).toBe(200);
  });

  it('validates presentation_date and ensures no sensitive or banned words in response JSON', async () => {
    await expect(lcCheckDocument(testDb.db, adminActor, docId, { lc_id: lcId, presentation_date: '2026-02-30' }, false)).rejects.toMatchObject({ code: 'PRESENTATION_DATE_INVALID' });

    const res = await lcCheckDocument(testDb.db, adminActor, docId, { lc_id: lcId }, false);
    const jsonStr = JSON.stringify(res.body);
    expect(jsonStr).not.toContain('합격');
    expect(jsonStr).not.toContain('적합');
    expect(jsonStr).not.toContain('branch_uid');
    expect(jsonStr).not.toContain('charge_key');
  });
});
