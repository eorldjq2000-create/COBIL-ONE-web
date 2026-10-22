import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { deleteLetterOfCredit } from './lcDelete';
import { createLetterOfCredit } from './lcCreate';
import { lcIdOf } from '@/lib/trade/lcInput';

const mocks = vi.hoisted(() => ({
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

const initialDoc = {
  lc_number: 'LC-001', issuing_bank: 'Bank A', applicant: 'App A', beneficiary: 'Ben A',
  port_of_loading: { name: 'Busan', locode: 'KRPUS' }, port_of_discharge: { name: 'Tokyo', locode: 'JPTYO' },
  latest_shipment_date: '2026-11-01', expiry_date: '2026-11-15', amount: '10000', currency: 'USD',
  presentation_days: 21, max_weight_kg: 500, tolerance_pct: 0, partial_shipment: null,
  bank_holidays: [], memo: 'memo', client_id: null, rev: 1, archived_at: null,
  branch_uid: 'br_01', created_at: 1000, created_by: 'u1', updated_at: 1000, updated_by: 'u1',
};

describe('lcDelete', () => {
  const cc = 'COMP_A';
  const lcId = lcIdOf(cc, 'LC-001');
  const actor = { uid: 'u_del', userData: { company_code: cc, role: 'member', branch_uid: 'br_01' } };
  let testDb: ReturnType<typeof makeTradeTestDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    testDb = makeTradeTestDb();
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    testDb.seed(`Companies/${cc}`, {});
    testDb.seed(`Companies/${cc}/LettersOfCredit/${lcId}`, { ...initialDoc });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  it('deletes LC completely when 0 referencing docs exist', async () => {
    const res = await deleteLetterOfCredit(testDb.db, actor, lcId);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: lcId, deleted: true });
    expect(testDb.read(`Companies/${cc}/LettersOfCredit/${lcId}`)).toBeNull();

    // Second call is 404
    await expect(deleteLetterOfCredit(testDb.db, actor, lcId)).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
  });

  it('archives LC when EXTRACTED or CONFIRMED doc references it', async () => {
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_ext`, {
      lc_id: lcId, status: 'EXTRACTED', doc_type: 'BL',
    });
    const res1 = await deleteLetterOfCredit(testDb.db, actor, lcId, { nowMs: 5000 });
    expect(res1.body).toEqual({ id: lcId, archived: true });

    const stored1 = testDb.read(`Companies/${cc}/LettersOfCredit/${lcId}`);
    expect(stored1.archived_at).toBe(5000);
    expect(stored1.rev).toBe(2);

    testDb.seed(`Companies/${cc}/LettersOfCredit/${lcId}`, { ...initialDoc, rev: 1 });
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_ext`, {
      lc_id: lcId, status: 'CONFIRMED', doc_type: 'BL',
    });
    const res2 = await deleteLetterOfCredit(testDb.db, actor, lcId);
    expect(res2.body).toEqual({ id: lcId, archived: true });
  });

  it('deletes LC when only VOID or DELETING docs reference it, ignoring other LCs', async () => {
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_void`, {
      lc_id: lcId, status: 'VOID', doc_type: 'BL',
    });
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_del`, {
      lc_id: lcId, status: 'DELETING', doc_type: 'BL',
    });
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_other_lc`, {
      lc_id: 'lc_other', status: 'CONFIRMED', doc_type: 'BL',
    });

    const res = await deleteLetterOfCredit(testDb.db, actor, lcId);
    expect(res.body).toEqual({ id: lcId, deleted: true });
    expect(testDb.read(`Companies/${cc}/LettersOfCredit/${lcId}`)).toBeNull();
  });

  it('returns archived: true with 0 writes if already archived', async () => {
    testDb.seed(`Companies/${cc}/LettersOfCredit/${lcId}`, { ...initialDoc, archived_at: 12345 });
    const writesBefore = testDb.writes.length;

    const res = await deleteLetterOfCredit(testDb.db, actor, lcId);
    expect(res.body).toEqual({ id: lcId, archived: true });
    expect(testDb.writes.length).toBe(writesBefore);
  });

  it('rejects nonexistent, other company, or other branch with 404 and 0 writes', async () => {
    const writesBefore = testDb.writes.length;
    await expect(deleteLetterOfCredit(testDb.db, actor, 'nonexistent')).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });

    testDb.seed('Companies/COMP_B/LettersOfCredit/lc_b', { ...initialDoc });
    await expect(deleteLetterOfCredit(testDb.db, actor, 'lc_b')).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });

    testDb.seed(`Companies/${cc}`, { branch_isolation: true });
    testDb.seed(`Companies/${cc}/LettersOfCredit/lc_other_branch`, { ...initialDoc, branch_uid: 'br_other' });
    const staffActor = { ...actor, userData: { ...actor.userData, role: 'staff' } };
    await expect(deleteLetterOfCredit(testDb.db, staffActor, 'lc_other_branch')).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
    expect(testDb.writes.length).toBe(writesBefore);
  });

  it('re-registering: fails with LC_EXISTS after archive, succeeds after delete', async () => {
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_ref`, { lc_id: lcId, status: 'CONFIRMED', doc_type: 'BL' });
    await deleteLetterOfCredit(testDb.db, actor, lcId);

    const createBody = {
      lc_number: 'LC-001', issuing_bank: 'Bank A', applicant: 'App A', beneficiary: 'Ben A',
      port_of_loading: 'Busan', port_of_discharge: 'Tokyo',
      latest_shipment_date: '2026-11-01', expiry_date: '2026-11-15', amount: '10000', currency: 'USD',
    };
    await expect(createLetterOfCredit(testDb.db, actor, createBody, 'idem_reg_123456789012'))
      .rejects.toMatchObject({ code: 'LC_EXISTS' });

    (testDb.db as any).docs.delete(`Companies/${cc}/LettersOfCredit/${lcId}`);
    (testDb.db as any).docs.delete(`Companies/${cc}/TradeDocuments/doc_ref`);

    const resCreated = await createLetterOfCredit(testDb.db, actor, createBody, 'idem_reg_234567890123');
    expect(resCreated.status).toBe(201);
  });

  it('handles intervening commit by archiving if reference doc arrives before tx', async () => {
    testDb.beforeNextTx(() => {
      testDb.seed(`Companies/${cc}/TradeDocuments/doc_race`, {
        lc_id: lcId, status: 'CONFIRMED', doc_type: 'BL',
      });
    });
    const res = await deleteLetterOfCredit(testDb.db, actor, lcId);
    expect(res.body).toEqual({ id: lcId, archived: true });
  });

  it('enforces permissions with 0 writes', async () => {
    const writesBefore = testDb.writes.length;
    const viewerActor = { uid: 'v1', userData: { company_code: cc, role: 'viewer' } };
    await expect(deleteLetterOfCredit(testDb.db, viewerActor, lcId)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(true);
    await expect(deleteLetterOfCredit(testDb.db, actor, lcId)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canManageWarehouse');
    await expect(deleteLetterOfCredit(testDb.db, actor, lcId)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockResolvedValue(true);
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: false });
    await expect(deleteLetterOfCredit(testDb.db, actor, lcId)).rejects.toMatchObject({ code: 'NOT_OPEN' });
    expect(testDb.writes.length).toBe(writesBefore);
  });
});
