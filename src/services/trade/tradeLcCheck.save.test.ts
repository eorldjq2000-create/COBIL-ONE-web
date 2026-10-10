import { describe, expect, it, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { lcCheckDocument } from './tradeLcCheck';

const mocks = vi.hoisted(() => ({
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

describe('tradeLcCheck.save (save mode §8-27)', () => {
  const cc = 'COMP_A';
  const docId = 'doc_save_1';
  const lcId = 'LC_SAVE_1';
  const reqId = 'req_unique_12345678';
  const adminActor = { uid: 'u_admin', userData: { company_code: cc, role: 'admin', branch_uid: 'b1' } };
  const salesActor = { uid: 'u_sales', userData: { company_code: cc, role: 'staff', branch_uid: 'b1' } };
  let testDb: ReturnType<typeof makeTradeTestDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    testDb = makeTradeTestDb();
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    testDb.seed(`Companies/${cc}`, {});
    testDb.seed(`Companies/${cc}/LettersOfCredit/${lcId}`, { rev: 2, lc_number: 'LC-SAVE', branch_uid: 'b1' });
    testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, {
      doc_type: 'BL', status: 'CONFIRMED', rev: 1, branch_uid: 'b1', lc_id: lcId,
      fields: { bl_number: { value: 'BL-SAVE' } },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  const validPayload = (overrides: Record<string, any> = {}) => ({
    lc_id: lcId, doc_rev: 1, expected_lc_rev: 2, request_id: reqId,
    ...overrides,
  });

  it('successful save updates lc_check, increments rev, creates idempotency doc, and returns matching rev', async () => {
    const res = await lcCheckDocument(testDb.db, adminActor, docId, validPayload(), true, { nowMs: 1000 });
    expect(res.status).toBe(200);
    expect(res.body.rev).toBe(2);
    expect(res.body.lc_check).toMatchObject({ lc_id: lcId, lc_rev: 2, doc_rev: 1, request_id: reqId });

    const doc = testDb.read(`Companies/${cc}/TradeDocuments/${docId}`);
    expect(doc.rev).toBe(2);
    expect(doc.lc_check.request_id).toBe(reqId);

    // Idempotency doc check
    const idemWrites = testDb.writes.filter((w) => w.includes('TradeIdempotency'));
    expect(idemWrites).toHaveLength(1);
    const idemPath = idemWrites[0].replace('set:', '');
    const idemDoc = testDb.read(idemPath);
    expect(idemDoc).toMatchObject({
      schema: 'trade_v1', operation: 'lc_check_save', doc_id: docId,
      created_at: 1000, expires_at: 1000 + 30 * 86_400_000,
    });
  });

  it('same request_id replay returns identical response with 0 writes and unchanged rev', async () => {
    const res1 = await lcCheckDocument(testDb.db, adminActor, docId, validPayload(), true);
    testDb.writes.length = 0;

    const res2 = await lcCheckDocument(testDb.db, adminActor, docId, validPayload(), true);
    expect(res2).toEqual(res1);
    expect(testDb.writes).toHaveLength(0);
    expect(testDb.read(`Companies/${cc}/TradeDocuments/${docId}`).rev).toBe(2);
  });

  it('save A -> save B -> replay A returns original result A with 0 writes', async () => {
    const resA = await lcCheckDocument(testDb.db, adminActor, docId, validPayload({ request_id: 'req_A_1234567890' }), true);
    const resB = await lcCheckDocument(testDb.db, adminActor, docId, validPayload({ doc_rev: 2, request_id: 'req_B_1234567890' }), true);
    expect(resB.body.rev).toBe(3);
    testDb.writes.length = 0;

    const replayA = await lcCheckDocument(testDb.db, adminActor, docId, validPayload({ request_id: 'req_A_1234567890' }), true);
    expect(replayA).toEqual(resA);
    expect(testDb.writes).toHaveLength(0);
  });

  it('same request_id with different payload or for different doc throws IDEMPOTENCY_MISMATCH', async () => {
    await lcCheckDocument(testDb.db, adminActor, docId, validPayload(), true);
    testDb.writes.length = 0;

    await expect(lcCheckDocument(testDb.db, adminActor, docId, validPayload({ presentation_date: '2026-10-10' }), true)).rejects.toMatchObject({ code: 'IDEMPOTENCY_MISMATCH' });
    expect(testDb.writes).toHaveLength(0);

    testDb.seed(`Companies/${cc}/TradeDocuments/doc_other`, { doc_type: 'BL', status: 'CONFIRMED', rev: 1, branch_uid: 'b1', lc_id: lcId, fields: {} });
    await expect(lcCheckDocument(testDb.db, adminActor, 'doc_other', validPayload(), true)).rejects.toMatchObject({ code: 'IDEMPOTENCY_MISMATCH' });
  });

  it('rejects doc_rev mismatch, expected_lc_rev mismatch, race condition, or beforeNextTx change with REV_CONFLICT', async () => {
    await expect(lcCheckDocument(testDb.db, adminActor, docId, validPayload({ doc_rev: 99 }), true)).rejects.toMatchObject({ code: 'REV_CONFLICT' });
    await expect(lcCheckDocument(testDb.db, adminActor, docId, validPayload({ expected_lc_rev: 99 }), true)).rejects.toMatchObject({ code: 'REV_CONFLICT' });

    // Concurrent two requests with same doc_rev
    const [p1, p2] = await Promise.allSettled([
      lcCheckDocument(testDb.db, adminActor, docId, validPayload({ request_id: 'req_conc_1_123456' }), true),
      lcCheckDocument(testDb.db, adminActor, docId, validPayload({ request_id: 'req_conc_2_123456' }), true),
    ]);
    const fulfilled = [p1, p2].filter((p) => p.status === 'fulfilled');
    const rejected = [p1, p2].filter((p) => p.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    // beforeNextTx
    testDb.beforeNextTx(() => {
      testDb.seed(`Companies/${cc}/TradeDocuments/${docId}`, { doc_type: 'BL', status: 'CONFIRMED', rev: 99, branch_uid: 'b1', lc_id: lcId, fields: {} });
    });
    await expect(lcCheckDocument(testDb.db, adminActor, docId, validPayload({ request_id: 'req_before_12345' }), true)).rejects.toMatchObject({ code: 'REV_CONFLICT' });
  });

  it('rejects EXTRACTED status (409), mismatched lc_id (400), no save permission (403), invalid request_id', async () => {
    testDb.seed(`Companies/${cc}/TradeDocuments/doc_ext`, { doc_type: 'BL', status: 'EXTRACTED', rev: 1, branch_uid: 'b1', lc_id: lcId, fields: {} });
    await expect(lcCheckDocument(testDb.db, adminActor, 'doc_ext', validPayload(), true)).rejects.toMatchObject({ code: 'INVALID_STATUS' });

    await expect(lcCheckDocument(testDb.db, adminActor, docId, validPayload({ lc_id: 'LC_WRONG' }), true)).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(true);
    await expect(lcCheckDocument(testDb.db, salesActor, docId, validPayload(), true)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockResolvedValue(true);
    await expect(lcCheckDocument(testDb.db, adminActor, docId, validPayload({ request_id: 'short' }), true)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('saved doc_refs contain only confirmed documents of the same LC, and response has no internal keys', async () => {
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_other`, { lc_id: 'LC_OTHER', status: 'CONFIRMED', doc_type: 'INVOICE', rev: 1, branch_uid: 'b1', fields: {} });
    testDb.seed(`Companies/${cc}/TradeDocuments/inv_same`, { lc_id: lcId, status: 'CONFIRMED', doc_type: 'INVOICE', rev: 1, branch_uid: 'b1', fields: {} });

    const res = await lcCheckDocument(testDb.db, adminActor, docId, validPayload(), true);
    expect((res.body as any).lc_check.doc_refs).toEqual([{ id: 'inv_same', rev: 1, doc_type: 'INVOICE' }]);

    const json = JSON.stringify(res.body);
    expect(json).not.toContain('charge_key');
    expect(json).not.toContain('r2_key');
    expect(json).not.toContain('request_hash');
  });
});
