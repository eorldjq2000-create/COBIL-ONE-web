import { describe, expect, it, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { patchTradeFields } from './tradeFieldsPatch';
import { StoredField } from './tradeFieldStore';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

const mocks = vi.hoisted(() => ({ checkWritePermission: vi.fn(), checkViewPermission: vi.fn() }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

function makeField(overrides: Partial<StoredField> = {}): StoredField {
  return {
    value: 'VAL', evidence_text: 'VAL', page: 1, status: 'OK', reason: null, normalized: 'VAL',
    source: 'gemini', candidates: [], override_reason: null, reviewed_by: null, reviewed_at: null, reviewed_via: null,
    ...overrides,
  };
}

describe('tradeFieldsPatch service', () => {
  const cc = 'COMP_A';
  const docId = 'doc_test_1';
  const adminActor = { uid: 'u_admin', userData: { company_code: cc, role: 'admin', branch_uid: 'b1' } };
  const warehouseOnlyActor = { uid: 'u_wh', userData: { company_code: cc, role: 'staff', branch_uid: 'b1' } };
  const viewOnlyActor = { uid: 'u_view', userData: { company_code: cc, role: 'staff', branch_uid: 'b1' } };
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

  function seedDoc(overrides: Record<string, any> = {}) {
    testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL', status: 'EXTRACTED', history: [], rev: 1, branch_uid: 'b1',
      created_at: 1000, updated_at: 1000, charge_key: 'ck_secret', r2_key: 'r2_secret',
      request_hash: 'hash_secret', lease_until: 5000, lc_id: 'LC123',
      fields: {
        bl_number: makeField({ value: 'BL123', status: 'UNCERTAIN', reviewed_at: null }), vessel: makeField({ value: 'OLD VESSEL', status: 'UNCERTAIN', reviewed_at: null }),
        package_unit: makeField({ value: 'BOX', status: 'OK', reviewed_at: null }), shipper: makeField({ value: 'SHIPPER CO', status: 'OK', reviewed_at: null }),
      },
      ...overrides,
    });
  }

  it('successful edit: updates rev, stores fields, adds history, sets updated_at to nowMs, returns 200 with merged rev', async () => {
    seedDoc();
    const res = await patchTradeFields(testDb.db, adminActor, docId, { rev: 1, changes: [{ field: 'vessel', value: 'NEW VESSEL' }] }, { nowMs: 2000 });
    expect(res.status).toBe(200);
    expect(res.body.rev).toBe(2);
    expect(testDb.writes).toEqual([`update:Companies/${cc}/TradeDocuments/${docId}`]);

    const updated = testDb.read(`Companies/${cc}/TradeDocuments/${docId}`);
    expect(updated.rev).toBe(2);
    expect(updated.updated_at).toBe(2000);
    expect(updated.fields.vessel.value).toBe('NEW VESSEL');
    expect(updated.fields.vessel.reviewed_via).toBe('edit');
    expect(updated.fields.vessel.reviewed_at).toBe(2000);
    expect(updated.history).toEqual([{ field: 'vessel', from: 'OLD VESSEL', to: 'NEW VESSEL', by: 'u_admin', at: 2000 }]);
    expect(res.body.rev).toBe(updated.rev);
  });

  it('supports confirm, override, and bulk operations individually', async () => {
    seedDoc({
      fields: {
        vessel: makeField({ status: 'UNCERTAIN', reason: 'AMBIGUOUS' }),
        bl_number: makeField({ status: 'FAILED_CHECK', reason: 'CHECK_DIGIT_MISMATCH' }),
        package_unit: makeField({ status: 'OK', reviewed_at: null }),
      },
    });
    const body = { rev: 1, confirm_ok_bulk: true, changes: [{ field: 'vessel', confirm: true }, { field: 'bl_number', override_reason: 'Confirmed by carrier' }] };
    const res = await patchTradeFields(testDb.db, adminActor, docId, body, { nowMs: 3000 });
    expect(res.status).toBe(200);

    const doc = testDb.read(`Companies/${cc}/TradeDocuments/${docId}`);
    expect(doc.fields.vessel.status).toBe('OK');
    expect(doc.fields.vessel.reviewed_via).toBe('single');
    expect(doc.fields.bl_number.override_reason).toBe('Confirmed by carrier');
    expect(doc.fields.package_unit.reviewed_via).toBe('bulk');
  });

  it('rejects with writes.length === 0 for each failure condition', async () => {
    seedDoc();
    const expectReject = async (actor: any, id: string, body: any, code: string) => {
      await expect(patchTradeFields(testDb.db, actor, id, body)).rejects.toMatchObject({ code });
      expect(testDb.writes.length).toBe(0);
    };

    // 1. viewer 403
    await expectReject(viewerActor, docId, { rev: 1, changes: [{ field: 'vessel', confirm: true }] }, 'FORBIDDEN');
    // 2. warehouse-only + INVOICE -> 404 (cannot read invoice)
    seedDoc({ doc_type: 'INVOICE' });
    await expectReject(warehouseOnlyActor, docId, { rev: 1, changes: [{ field: 'currency', confirm: true }] }, 'DOC_NOT_FOUND');
    // 3. canViewSales only (no write permission) -> 403
    seedDoc({ doc_type: 'BL' });
    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(true);
    await expectReject(viewOnlyActor, docId, { rev: 1, changes: [{ field: 'vessel', confirm: true }] }, 'FORBIDDEN');
    // 4. wrong company doc id -> 404
    await expectReject(adminActor, 'non_existent_doc', { rev: 1, changes: [{ field: 'vessel', confirm: true }] }, 'DOC_NOT_FOUND');
    // 5. branch isolation: doc in other branch -> 404
    testDb.seed(`Companies/${cc}`, { branch_isolation: true });
    seedDoc({ branch_uid: 'b2' });
    await expectReject(warehouseOnlyActor, docId, { rev: 1, changes: [{ field: 'vessel', confirm: true }] }, 'DOC_NOT_FOUND');
    testDb.seed(`Companies/${cc}`, {}); // restore
    // 6. switch off -> 409 NOT_OPEN
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: false });
    seedDoc();
    await expectReject(adminActor, docId, { rev: 1, changes: [{ field: 'vessel', confirm: true }] }, 'NOT_OPEN');
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: true }); // restore
    // 7. invalid statuses: UPLOADED, RETRYING, CONFIRMED, VOID, FAILED -> 409
    for (const st of ['UPLOADED', 'RETRYING', 'CONFIRMED', 'VOID', 'FAILED']) {
      seedDoc({ status: st });
      await expectReject(adminActor, docId, { rev: 1, changes: [{ field: 'vessel', confirm: true }] }, 'INVALID_STATUS');
    }
    // 8. unknown field -> 400 UNKNOWN_FIELD
    seedDoc({ status: 'EXTRACTED' });
    await expectReject(adminActor, docId, { rev: 1, changes: [{ field: 'unknown_box', confirm: true }] }, 'UNKNOWN_FIELD');
    // 9. rev conflict -> 409 REV_CONFLICT with current_rev
    try {
      await patchTradeFields(testDb.db, adminActor, docId, { rev: 99, changes: [{ field: 'vessel', confirm: true }] });
      expect.unreachable();
    } catch (err: any) {
      expect(err).toBeInstanceOf(TradeDocError);
      expect(err.code).toBe('REV_CONFLICT');
      expect(err.detail).toEqual({ current_rev: 1 });
      expect(testDb.writes.length).toBe(0);
    }
    // 10. validation rejection -> VALUE_INVALID
    await expectReject(adminActor, docId, { rev: 1, changes: [{ field: 'vessel', value: 'a'.repeat(501) }] }, 'VALUE_INVALID');
  });

  it('concurrency: simultaneous PATCH with same rev results in 1 success, 1 REV_CONFLICT, and rev +1', async () => {
    seedDoc();
    const p1 = patchTradeFields(testDb.db, adminActor, docId, { rev: 1, changes: [{ field: 'vessel', value: 'VESSEL_A' }] }, { nowMs: 2000 });
    const p2 = patchTradeFields(testDb.db, adminActor, docId, { rev: 1, changes: [{ field: 'vessel', value: 'VESSEL_B' }] }, { nowMs: 2000 });
    const results = await Promise.allSettled([p1, p2]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason.code).toBe('REV_CONFLICT');
    expect(testDb.read(`Companies/${cc}/TradeDocuments/${docId}`).rev).toBe(2);
  });

  it('intervening commit: beforeNextTx alters document to CONFIRMED rev+1 -> tx rejects with INVALID_STATUS, writes 0', async () => {
    seedDoc();
    testDb.beforeNextTx(() => {
      const cur = testDb.read(`Companies/${cc}/TradeDocuments/${docId}`);
      testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, { ...cur, status: 'CONFIRMED', rev: cur.rev + 1 });
    });
    await expect(patchTradeFields(testDb.db, adminActor, docId, { rev: 1, changes: [{ field: 'vessel', confirm: true }] })).rejects.toMatchObject({ code: 'INVALID_STATUS' });
    expect(testDb.writes.length).toBe(0);
  });

  it('sanitizes response: strips internal keys (charge_key, r2_key, request_hash, lease_until)', async () => {
    seedDoc();
    const res = await patchTradeFields(testDb.db, adminActor, docId, { rev: 1, changes: [{ field: 'vessel', confirm: true }] });
    const bodyStr = JSON.stringify(res.body);
    expect(bodyStr).not.toContain('charge_key');
    expect(bodyStr).not.toContain('r2_key');
    expect(bodyStr).not.toContain('request_hash');
    expect(bodyStr).not.toContain('lease_until');
  });

  it('strips lc_id, lc_check from response for warehouse-only actor on BL document', async () => {
    seedDoc();
    mocks.checkWritePermission.mockImplementation(async (_uid, _cc, perm) => perm === 'canManageWarehouse');
    mocks.checkViewPermission.mockResolvedValue(false);
    const res = await patchTradeFields(testDb.db, warehouseOnlyActor, docId, { rev: 1, changes: [{ field: 'vessel', confirm: true }] });
    const bodyKeys = Object.keys(res.body);
    expect(bodyKeys).not.toContain('lc_id');
    expect(bodyKeys).not.toContain('lc_check');
    expect(bodyKeys).not.toContain('lc_summary');
  });

  it('model-generated status:OK remains UNCERTAIN if seeded UNCERTAIN until explicitly confirmed', async () => {
    seedDoc({
      fields: {
        vessel: makeField({ value: 'MODEL_OK_VAL', status: 'UNCERTAIN', reviewed_at: null }),
        bl_number: makeField({ value: 'BL123', status: 'UNCERTAIN', reviewed_at: null }),
      },
    });
    await patchTradeFields(testDb.db, adminActor, docId, { rev: 1, changes: [{ field: 'vessel', value: 'EDITED_VESSEL' }] });
    expect(testDb.read(`Companies/${cc}/TradeDocuments/${docId}`).fields.bl_number.status).toBe('UNCERTAIN');
  });

  it('aborts all writes if any single change in changes is rejected', async () => {
    seedDoc();
    const badBody = { rev: 1, changes: [{ field: 'vessel', value: 'VALID_NEW_VESSEL' }, { field: 'bl_number', value: 'BAD<SCRIPT>' }] };
    await expect(patchTradeFields(testDb.db, adminActor, docId, badBody)).rejects.toMatchObject({ code: 'VALUE_INVALID' });
    expect(testDb.writes.length).toBe(0);
    expect(testDb.read(`Companies/${cc}/TradeDocuments/${docId}`).fields.vessel.value).toBe('OLD VESSEL');
  });
});
