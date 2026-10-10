import { describe, expect, it, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from '@/services/trade/testing/tradeTestDb';
import { patchTradeFields } from '@/services/trade/tradeFieldsPatch';
import { confirmTradeDocument } from '@/services/trade/tradeConfirm';
import { lcCheckDocument } from '@/services/trade/tradeLcCheck';
import { StoredField } from '@/services/trade/tradeFieldStore';

const mocks = vi.hoisted(() => ({
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

function makeField(val = '100'): StoredField {
  return {
    value: val, evidence_text: val, page: 1, status: 'OK', reason: null, normalized: val,
    source: 'human', candidates: [], override_reason: null, reviewed_by: 'u_1', reviewed_at: 1000, reviewed_via: 'single',
  };
}

function getFullBlFields(): Record<string, StoredField> {
  const req = ['bl_number', 'shipper', 'consignee', 'vessel', 'port_of_loading', 'port_of_discharge', 'on_board_date', 'container_numbers', 'packages_total', 'gross_weight_kg'];
  const f: Record<string, StoredField> = {};
  for (const k of req) f[k] = makeField(k === 'container_numbers' ? ['MSCU1234567'] as any : '100');
  return f;
}

describe('T-5a Multi-tenant Isolation Matrix (§8-13)', () => {
  const compA = 'COMP_A';
  const compB = 'COMP_B';
  const docA = 'doc_a_1';
  const docB = 'doc_b_1';
  const actorA = { uid: 'u_a', userData: { company_code: compA, role: 'admin', branch_uid: 'b1' } };
  const staffA_b1 = { uid: 'u_s1', userData: { company_code: compA, role: 'staff', branch_uid: 'b1' } };
  let testDb: ReturnType<typeof makeTradeTestDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    testDb = makeTradeTestDb();
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    testDb.seed(`Companies/${compA}`, {});
    testDb.seed(`Companies/${compB}`, {});
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  it('Company A user cannot access Company B document via PATCH/confirm/lcCheck, writes: 0, B unchanged', async () => {
    testDb.seed(`Companies/${compB}/TradeDocuments/${docB}`, {
      doc_type: 'BL', status: 'EXTRACTED', rev: 1, fields: getFullBlFields(),
    });

    await expect(patchTradeFields(testDb.db, actorA, docB, { rev: 1, changes: [{ field: 'vessel', value: 'HACK' }] })).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
    await expect(confirmTradeDocument(testDb.db, actorA, docB, { rev: 1 })).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
    await expect(lcCheckDocument(testDb.db, actorA, docB, { lc_id: 'LC1' }, false)).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
    await expect(lcCheckDocument(testDb.db, actorA, docB, { lc_id: 'LC1', doc_rev: 1, expected_lc_rev: 1, request_id: 'req_12345678901234' }, true)).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });

    expect(testDb.writes).toHaveLength(0);
    expect(testDb.read(`Companies/${compB}/TradeDocuments/${docB}`).rev).toBe(1);
  });

  it('Company B LC id used in Company A documents/requests is rejected with 404, writes: 0', async () => {
    testDb.seed(`Companies/${compB}/LettersOfCredit/LC_B`, { rev: 1, lc_number: 'LC_B' });
    testDb.seed(`Companies/${compA}/TradeDocuments/${docA}`, {
      doc_type: 'BL', status: 'CONFIRMED', rev: 1, fields: getFullBlFields(), lc_id: 'LC_A',
    });

    await expect(lcCheckDocument(testDb.db, actorA, docA, { lc_id: 'LC_B' }, false)).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });

    testDb.seed(`Companies/${compA}/TradeDocuments/doc_a_bad_lc`, {
      doc_type: 'BL', status: 'EXTRACTED', rev: 1, fields: getFullBlFields(), lc_id: 'LC_B',
    });
    await expect(confirmTradeDocument(testDb.db, actorA, 'doc_a_bad_lc', { rev: 1 })).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
    expect(testDb.writes).toHaveLength(0);
  });

  it('rejects cross-branch documents, LCs, and include_doc_ids when branch isolation is on', async () => {
    testDb.seed(`Companies/${compA}`, { branch_isolation: true });
    testDb.seed(`Companies/${compA}/LettersOfCredit/LC_B2`, { rev: 1, branch_uid: 'b2' });
    testDb.seed(`Companies/${compA}/TradeDocuments/doc_b2`, {
      doc_type: 'BL', status: 'CONFIRMED', rev: 1, branch_uid: 'b2', lc_id: 'LC_B1', fields: {},
    });
    testDb.seed(`Companies/${compA}/TradeDocuments/${docA}`, {
      doc_type: 'BL', status: 'CONFIRMED', rev: 1, branch_uid: 'b1', lc_id: 'LC_B1', fields: {},
    });
    testDb.seed(`Companies/${compA}/LettersOfCredit/LC_B1`, { rev: 1, branch_uid: 'b1' });

    await expect(confirmTradeDocument(testDb.db, staffA_b1, 'doc_b2', { rev: 1 })).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
    await expect(lcCheckDocument(testDb.db, staffA_b1, docA, { lc_id: 'LC_B2' }, false)).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
    await expect(lcCheckDocument(testDb.db, staffA_b1, docA, { lc_id: 'LC_B1', include_doc_ids: ['doc_b2'] }, false)).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
  });

  it('rejects injected branch_uid, branch_id, and company_code in request bodies with INVALID_INPUT', async () => {
    testDb.seed(`Companies/${compA}/TradeDocuments/${docA}`, {
      doc_type: 'BL', status: 'EXTRACTED', rev: 1, fields: getFullBlFields(),
    });

    await expect(patchTradeFields(testDb.db, actorA, docA, { rev: 1, branch_uid: 'b2', changes: [] })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(confirmTradeDocument(testDb.db, actorA, docA, { rev: 1, company_code: compB })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(lcCheckDocument(testDb.db, actorA, docA, { lc_id: 'LC1', branch_id: 'b2' }, false)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(testDb.writes).toHaveLength(0);
  });

  it('shipment trade_docs summary is written ONLY to Company A shipment, leaving Company B shipment untouched', async () => {
    const shipId = 'shared_ship_id';
    testDb.seed(`Companies/${compA}/Shipments/${shipId}`, { trade_docs: null });
    testDb.seed(`Companies/${compB}/Shipments/${shipId}`, { trade_docs: null });

    testDb.seed(`Companies/${compA}/TradeDocuments/${docA}`, {
      doc_type: 'BL', status: 'EXTRACTED', rev: 1, shipment_id: shipId, lc_id: null,
      fields: getFullBlFields(),
    });

    const res = await confirmTradeDocument(testDb.db, actorA, docA, { rev: 1 });
    expect(res.status).toBe(200);

    const shipA = testDb.read(`Companies/${compA}/Shipments/${shipId}`);
    expect(shipA.trade_docs).toEqual({ bl_doc_id: docA, bl_number: '100' });

    const shipB = testDb.read(`Companies/${compB}/Shipments/${shipId}`);
    expect(shipB.trade_docs).toBeNull();
  });

  it('rejects path traversal and invalid document ids (../, %2e%2e, 65 chars, empty) with 404', async () => {
    for (const badId of ['../doc', '%2e%2e', 'a'.repeat(65), '']) {
      await expect(confirmTradeDocument(testDb.db, actorA, badId, { rev: 1 })).rejects.toMatchObject({ code: 'DOC_NOT_FOUND' });
    }
  });
});
