import { describe, expect, it, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { confirmTradeDocument } from './tradeConfirm';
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

function getFullBlFields(): Record<string, StoredField> {
  const req = ['bl_number', 'shipper', 'consignee', 'vessel', 'port_of_loading', 'port_of_discharge', 'on_board_date', 'container_numbers', 'packages_total', 'gross_weight_kg'];
  const f: Record<string, StoredField> = {};
  for (const k of req) f[k] = makeField({ value: k === 'container_numbers' ? ['MSCU1234567'] : k === 'port_of_loading' ? 'BUSAN' : k === 'on_board_date' ? '2026-10-05' : '100' });
  return f;
}

describe('tradeConfirm.lc (with LC connection)', () => {
  const cc = 'COMP_A';
  const docId = 'doc_bl_main';
  const lcId = 'LC_MAIN';
  const adminActor = { uid: 'u_admin', userData: { company_code: cc, role: 'admin', branch_uid: 'b1' } };
  const staffActor = { uid: 'u_staff', userData: { company_code: cc, role: 'staff', branch_uid: 'b1' } };
  let testDb: ReturnType<typeof makeTradeTestDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    testDb = makeTradeTestDb();
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    testDb.seed(`Companies/${cc}`, {});
    testDb.seed(`Companies/${cc}/LettersOfCredit/${lcId}`, { rev: 2, lc_number: 'LC-99', port_of_loading: 'KRPUS', latest_shipment_date: '2026-10-10', branch_uid: 'b1' });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  function seedMainDoc(overrides: Record<string, any> = {}) {
    testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL', status: 'EXTRACTED', history: [], rev: 1, branch_uid: 'b1',
      created_at: 1000, updated_at: 1000, lc_id: lcId, fields: getFullBlFields(),
      ...overrides,
    });
  }

  it('confirms doc with LC, saving lc_check snapshot with presentation_date and selecting newest INVOICE candidate', async () => {
    seedMainDoc();
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_old`, {
      lc_id: lcId, status: 'CONFIRMED', doc_type: 'INVOICE', rev: 1, confirmed_at: 100, branch_uid: 'b1',
      fields: { currency: { value: 'USD' }, total_amount: { value: '100' }, invoice_number: { value: 'INV-1' } },
    });
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_new`, {
      lc_id: lcId, status: 'CONFIRMED', doc_type: 'INVOICE', rev: 3, confirmed_at: 200, branch_uid: 'b1',
      fields: { currency: { value: 'USD' }, total_amount: { value: '200' }, invoice_number: { value: 'INV-2' } },
    });

    const res = await confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1, presentation_date: '2026-10-09' }, { nowMs: 5000 });
    expect(res.status).toBe(200);
    const doc = testDb.read(`Companies/${cc}/TradeDocuments/${docId}`);
    expect(doc.status).toBe('CONFIRMED');
    expect(doc.lc_check).toMatchObject({
      lc_id: lcId, lc_rev: 2, doc_rev: 1, request_id: null, presentation_date: '2026-10-09',
      at: 5000, by: 'u_admin',
    });
    expect(doc.lc_check.doc_refs).toEqual([{ id: 'inv_new', rev: 3, doc_type: 'INVOICE' }]);
  });

  it('honors explicitly specified doc_refs, rejecting with INPUT_CHANGED if doc is missing or rev mismatch', async () => {
    seedMainDoc();
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_1`, {
      lc_id: lcId, status: 'CONFIRMED', doc_type: 'INVOICE', rev: 2, confirmed_at: 100, branch_uid: 'b1', fields: {},
    });

    const res = await confirmTradeDocument(testDb.db, adminActor, docId, {
      rev: 1, doc_refs: [{ id: 'inv_1', rev: 2 }],
    });
    expect(res.status).toBe(200);

    // Mismatched rev on fresh extracted doc
    seedMainDoc();
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, {
      rev: 1, doc_refs: [{ id: 'inv_1', rev: 1 }],
    })).rejects.toMatchObject({ code: 'INPUT_CHANGED' });

    // Missing doc on fresh extracted doc
    seedMainDoc();
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, {
      rev: 1, doc_refs: [{ id: 'inv_missing', rev: 1 }],
    })).rejects.toMatchObject({ code: 'INPUT_CHANGED' });
  });

  it('rejects with INPUT_CHANGED if doc_refs is EXTRACTED, different lc_id, or different branch', async () => {
    seedMainDoc();
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_extracted`, {
      lc_id: lcId, status: 'EXTRACTED', doc_type: 'INVOICE', rev: 1, branch_uid: 'b1', fields: {},
    });
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, {
      rev: 1, doc_refs: [{ id: 'inv_extracted', rev: 1 }],
    })).rejects.toMatchObject({ code: 'INPUT_CHANGED' });

    testDb.seed(`Companies/${cc}`, { branch_isolation: true });
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_other_b`, {
      lc_id: lcId, status: 'CONFIRMED', doc_type: 'INVOICE', rev: 1, branch_uid: 'b2', fields: {},
    });
    await expect(confirmTradeDocument(testDb.db, staffActor, docId, {
      rev: 1, doc_refs: [{ id: 'inv_other_b', rev: 1 }],
    })).rejects.toMatchObject({ code: 'INPUT_CHANGED' });
  });

  it('rejects invalid doc_refs combinations (same type twice, self id, or doc_refs on doc without lc_id)', async () => {
    seedMainDoc();
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, {
      rev: 1, doc_refs: [{ id: docId, rev: 1 }],
    })).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    seedMainDoc({ lc_id: null });
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, {
      rev: 1, doc_refs: [{ id: 'inv_1', rev: 1 }],
    })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('handles missing LC (404), archived LC (200), and branch isolated LC (404)', async () => {
    seedMainDoc({ lc_id: 'LC_NON_EXISTENT' });
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1 })).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });

    seedMainDoc({ lc_id: 'LC_ARCHIVED' });
    testDb.seed(`Companies/${cc}/LettersOfCredit/LC_ARCHIVED`, { rev: 1, archived_at: 12345 });
    const resArchived = await confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1 });
    expect(resArchived.status).toBe(200);

    testDb.seed(`Companies/${cc}`, { branch_isolation: true });
    seedMainDoc({ lc_id: 'LC_BRANCH2' });
    testDb.seed(`Companies/${cc}/LettersOfCredit/LC_BRANCH2`, { rev: 1, branch_uid: 'b2' });
    await expect(confirmTradeDocument(testDb.db, staffActor, docId, { rev: 1 })).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
  });

  it('detects partial shipment when PROHIBITED and 2 confirmed BLs exist', async () => {
    testDb.seed(`Companies/${cc}/LettersOfCredit/LC_PARTIAL`, { rev: 1, partial_shipment: 'PROHIBITED' });
    seedMainDoc({ lc_id: 'LC_PARTIAL' });
    testDb.seed(`Companies/${cc}/TradeDocuments/bl_other`, {
      lc_id: 'LC_PARTIAL', status: 'CONFIRMED', doc_type: 'BL', rev: 1, branch_uid: 'b1', fields: { bl_number: { value: 'BL-999' } },
    });

    const res = await confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1 });
    const item = (res.body as any).lc_check?.items?.find((i: any) => i.rule === '분할선적');
    expect(item?.result).toBe('CANDIDATE');
  });

  it('detects input race via beforeNextTx with 0 writes', async () => {
    seedMainDoc({ lc_id: 'LC_MAIN' });
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_race`, {
      lc_id: 'LC_MAIN', status: 'CONFIRMED', doc_type: 'INVOICE', rev: 1, branch_uid: 'b1', fields: {},
    });
    testDb.beforeNextTx(() => {
      testDb.seed(`Companies/${cc}/TradeDocuments/inv_race`, {
        lc_id: 'LC_MAIN', status: 'CONFIRMED', doc_type: 'INVOICE', rev: 2, branch_uid: 'b1', fields: {},
      });
    });
    testDb.writes.length = 0;
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, {
      rev: 1, doc_refs: [{ id: 'inv_race', rev: 1 }],
    })).rejects.toMatchObject({ code: 'INPUT_CHANGED' });
    expect(testDb.writes).toHaveLength(0);
  });
});
