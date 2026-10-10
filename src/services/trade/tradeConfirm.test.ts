import { describe, expect, it, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { confirmTradeDocument } from './tradeConfirm';
import { patchTradeFields } from './tradeFieldsPatch';
import { StoredField } from './tradeFieldStore';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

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

function getFullBlFields(overrides: Record<string, Partial<StoredField>> = {}): Record<string, StoredField> {
  const requiredBL = [
    'bl_number', 'shipper', 'consignee', 'vessel', 'port_of_loading',
    'port_of_discharge', 'on_board_date', 'container_numbers', 'packages_total', 'gross_weight_kg',
  ];
  const fields: Record<string, StoredField> = {};
  for (const f of requiredBL) {
    fields[f] = makeField({ value: f === 'container_numbers' ? ['MSCU1234567'] : '100', ...(overrides[f] ?? {}) });
  }
  return fields;
}

describe('tradeConfirm service (without LC)', () => {
  const cc = 'COMP_A';
  const docId = 'doc_c_1';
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
    mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canManageWarehouse');
    mocks.checkViewPermission.mockResolvedValue(false);
  });

  function seedBlDoc(overrides: Record<string, any> = {}) {
    const fields = overrides.fields ? { ...getFullBlFields(), ...overrides.fields } : getFullBlFields();
    testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL', status: 'EXTRACTED', history: [], rev: 1, branch_uid: 'b1',
      created_at: 1000, updated_at: 1000, lc_id: null,
      ...overrides,
      fields,
    });
  }

  it('confirms successfully when all fields are reviewed and OK', async () => {
    seedBlDoc();
    const res = await confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1 }, { nowMs: 2000 });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('CONFIRMED');
    expect(res.body.confirmed_by).toBe('u_admin');
    expect(res.body.confirmed_at).toBe(2000);
    expect(res.body.rev).toBe(2);
    expect(res.body.lc_check).toBeNull();
  });

  it('blocks confirmation when fields are unreviewed, uncertain, failed without override, or empty', async () => {
    seedBlDoc({ fields: { bl_number: makeField({ reviewed_at: null }) } });
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1 })).rejects.toThrow(TradeDocError);
    expect(testDb.writes).toHaveLength(0);

    seedBlDoc({ fields: { bl_number: makeField({ status: 'UNCERTAIN' }) } });
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1 })).rejects.toThrow('확정할 수 없는 칸이 남아 있습니다.');

    seedBlDoc({ fields: { bl_number: makeField({ status: 'FAILED_CHECK', override_reason: null }) } });
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1 })).rejects.toThrow(TradeDocError);

    seedBlDoc({ fields: { bl_number: makeField({ status: 'FAILED_CHECK', override_reason: 'Reason' }) } });
    const res = await confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1 });
    expect(res.status).toBe(200);

    seedBlDoc({ fields: { bl_number: makeField({ value: '' }) } });
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1 })).rejects.toThrow(TradeDocError);
  });

  it('re-submitting confirm on already CONFIRMED doc or PATCH on CONFIRMED doc fails with 409 INVALID_STATUS', async () => {
    seedBlDoc({ status: 'CONFIRMED', rev: 2 });
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, { rev: 2 })).rejects.toThrow(TradeDocError);
    expect(testDb.writes).toHaveLength(0);

    await expect(patchTradeFields(testDb.db, adminActor, docId, { rev: 2, changes: [] })).rejects.toThrow(TradeDocError);
  });

  it('handles authorization, branch isolation, and invalid statuses with 0 writes', async () => {
    seedBlDoc();
    await expect(confirmTradeDocument(testDb.db, viewerActor, docId, { rev: 1 })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(true);
    await expect(confirmTradeDocument(testDb.db, salesActor, docId, { rev: 1 })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canManageWarehouse');
    mocks.checkViewPermission.mockResolvedValue(false);
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_inv`, { doc_type: 'INVOICE', status: 'EXTRACTED', rev: 1, branch_uid: 'b1' });
    await expect(confirmTradeDocument(testDb.db, warehouseActor, 'doc_inv', { rev: 1 })).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });

    await expect(confirmTradeDocument(testDb.db, adminActor, 'non_existent', { rev: 1 })).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: false });
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1 })).rejects.toMatchObject({ code: 'NOT_OPEN' });
    expect(testDb.writes).toHaveLength(0);
  });

  it('BL with shipment_id updates shipment trade_docs, but missing shipment is ignored without error', async () => {
    const shipId = 'ship_99';
    testDb.seed(`Companies/${cc}/Shipments/${shipId}`, { trade_docs: null });
    seedBlDoc({ shipment_id: shipId, fields: { bl_number: makeField({ value: 'BL-999' }) } });

    const res = await confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1 });
    expect(res.status).toBe(200);
    const ship = testDb.read(`Companies/${cc}/Shipments/${shipId}`);
    expect(ship.trade_docs).toEqual({ bl_doc_id: docId, bl_number: 'BL-999' });

    // Missing shipment
    const docId2 = 'doc_c_2';
    testDb.seed(`Companies/${cc}/TradeDocuments/${docId2}`, {
      doc_type: 'BL', status: 'EXTRACTED', rev: 1, branch_uid: 'b1', shipment_id: 'deleted_ship',
      fields: getFullBlFields({ bl_number: makeField({ value: 'BL-2' }) }),
    });
    const res2 = await confirmTradeDocument(testDb.db, adminActor, docId2, { rev: 1 });
    expect(res2.status).toBe(200);
  });

  it('handles race conditions with Promise.all and concurrent beforeNextTx revision change', async () => {
    seedBlDoc();
    const [p1, p2] = await Promise.allSettled([
      confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1 }),
      confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1 }),
    ]);
    const fulfilled = [p1, p2].filter((p) => p.status === 'fulfilled');
    const rejected = [p1, p2].filter((p) => p.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const docId3 = 'doc_c_3';
    testDb.seed(`Companies/${cc}/TradeDocuments/${docId3}`, {
      doc_type: 'BL', status: 'EXTRACTED', rev: 1, branch_uid: 'b1', fields: getFullBlFields(),
    });
    testDb.beforeNextTx(() => {
      testDb.seed(`Companies/${cc}/TradeDocuments/${docId3}`, {
        doc_type: 'BL', status: 'EXTRACTED', rev: 2, branch_uid: 'b1', fields: getFullBlFields(),
      });
    });
    await expect(confirmTradeDocument(testDb.db, adminActor, docId3, { rev: 1 })).rejects.toMatchObject({ code: 'REV_CONFLICT' });
  });

  it('warehouse actor cannot see lc_id or lc_check in response, invalid payload inputs rejected', async () => {
    seedBlDoc({ lc_id: 'LC123' });
    testDb.seed(`Companies/${cc}/LettersOfCredit/LC123`, { rev: 1 });
    mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canManageWarehouse');
    mocks.checkViewPermission.mockResolvedValue(false);

    const res = await confirmTradeDocument(testDb.db, warehouseActor, docId, { rev: 1 });
    expect(res.status).toBe(200);
    expect(res.body.lc_id).toBeUndefined();
    expect(res.body.lc_check).toBeUndefined();

    await expect(confirmTradeDocument(testDb.db, adminActor, docId, { rev: '1' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(confirmTradeDocument(testDb.db, adminActor, docId, { rev: 1, presentation_date: '2026-02-30' })).rejects.toMatchObject({ code: 'PRESENTATION_DATE_INVALID' });
  });
});
