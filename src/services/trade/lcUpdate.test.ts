import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { updateLetterOfCredit } from './lcUpdate';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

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
  bank_holidays: [], memo: 'old memo', client_id: 'cli-01', rev: 1, archived_at: null,
  branch_uid: 'br_01', created_at: 1000, created_by: 'u_init', updated_at: 1000, updated_by: 'u_init',
};

describe('lcUpdate', () => {
  const cc = 'COMP_A';
  const lcId = 'lc_doc_001';
  const actor = { uid: 'u_editor', userData: { company_code: cc, role: 'member', branch_uid: 'br_01' } };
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

  it('updates fields normally, increments rev, preserves unchanged, hides branch_uid', async () => {
    const res = await updateLetterOfCredit(testDb.db, actor, lcId, {
      rev: 1, amount: '25000', memo: 'updated memo',
    }, { nowMs: 2000 });

    expect(res.status).toBe(200);
    expect(res.body.lc.rev).toBe(2);
    expect(res.body.lc.amount).toBe('25000');
    expect(res.body.lc.memo).toBe('updated memo');
    expect(res.body.lc.issuing_bank).toBe('Bank A');
    expect(res.body.lc.updated_by).toBe('u_editor');
    expect(res.body.lc.updated_at).toBe(2000);
    expect((res.body.lc as any).branch_uid).toBeUndefined();

    const stored = testDb.read(`Companies/${cc}/LettersOfCredit/${lcId}`);
    expect(stored.rev).toBe(2);
    expect(stored.lc_number).toBe('LC-001');
    expect(stored.branch_uid).toBe('br_01');
  });

  it('recalculates locode on port update, and allows clearing optional fields', async () => {
    const res = await updateLetterOfCredit(testDb.db, actor, lcId, {
      rev: 1, port_of_loading: 'Los Angeles', max_weight_kg: null, client_id: null, memo: '',
    });
    expect((res.body.lc.port_of_loading as any).locode).toBe('USLAX');
    expect(res.body.lc.max_weight_kg).toBeNull();
    expect(res.body.lc.client_id).toBeNull();
    expect(res.body.lc.memo).toBe('');
  });

  it('validates merged dates and rejects if expiry is before shipment date', async () => {
    const writesBefore = testDb.writes.length;
    await expect(updateLetterOfCredit(testDb.db, actor, lcId, {
      rev: 1, expiry_date: '2026-10-30',
    })).rejects.toMatchObject({ code: 'INVALID_LC' });
    expect(testDb.writes.length).toBe(writesBefore);
  });

  it('handles rev conflict (409 REV_CONFLICT) and concurrent updates', async () => {
    const writesBefore = testDb.writes.length;
    await expect(updateLetterOfCredit(testDb.db, actor, lcId, { rev: 99, amount: '123' }))
      .rejects.toMatchObject({ code: 'REV_CONFLICT', detail: { current_rev: 1 } });
    expect(testDb.writes.length).toBe(writesBefore);

    const p1 = updateLetterOfCredit(testDb.db, actor, lcId, { rev: 1, amount: '111' });
    const p2 = updateLetterOfCredit(testDb.db, actor, lcId, { rev: 1, amount: '222' });
    const results = await Promise.allSettled([p1, p2]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ code: 'REV_CONFLICT' });
  });

  it('detects intervening commit and rejects with 409', async () => {
    testDb.beforeNextTx(() => {
      const cur = testDb.read(`Companies/${cc}/LettersOfCredit/${lcId}`);
      testDb.seed(`Companies/${cc}/LettersOfCredit/${lcId}`, { ...cur, rev: 2 });
    });
    await expect(updateLetterOfCredit(testDb.db, actor, lcId, { rev: 1, amount: '333' }))
      .rejects.toMatchObject({ code: 'REV_CONFLICT' });
  });

  it('rejects archived, nonexistent, other company, or other branch with 404', async () => {
    testDb.seed(`Companies/${cc}/LettersOfCredit/lc_archived`, { ...initialDoc, archived_at: 1000 });
    await expect(updateLetterOfCredit(testDb.db, actor, 'lc_archived', { rev: 1, amount: '123' }))
      .rejects.toMatchObject({ code: 'LC_NOT_FOUND' });

    await expect(updateLetterOfCredit(testDb.db, actor, 'lc_nonexistent', { rev: 1, amount: '123' }))
      .rejects.toMatchObject({ code: 'LC_NOT_FOUND' });

    testDb.seed('Companies/COMP_B/LettersOfCredit/lc_b', { ...initialDoc });
    await expect(updateLetterOfCredit(testDb.db, actor, 'lc_b', { rev: 1, amount: '123' }))
      .rejects.toMatchObject({ code: 'LC_NOT_FOUND' });

    testDb.seed(`Companies/${cc}`, { branch_isolation: true });
    testDb.seed(`Companies/${cc}/LettersOfCredit/lc_other_branch`, { ...initialDoc, branch_uid: 'br_other' });
    const staffActor = { ...actor, userData: { ...actor.userData, role: 'staff' } };
    await expect(updateLetterOfCredit(testDb.db, staffActor, 'lc_other_branch', { rev: 1, amount: '123' }))
      .rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
  });

  it('rejects lc_number in body or invalid IDs with 0 writes', async () => {
    const writesBefore = testDb.writes.length;
    await expect(updateLetterOfCredit(testDb.db, actor, lcId, { rev: 1, lc_number: 'NEW' }))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' });

    for (const badId of ['../x', '', 'a'.repeat(201), '.']) {
      await expect(updateLetterOfCredit(testDb.db, actor, badId, { rev: 1, amount: '123' }))
        .rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
    }
    expect(testDb.writes.length).toBe(writesBefore);
  });

  it('enforces permissions with 0 writes', async () => {
    const writesBefore = testDb.writes.length;
    const viewerActor = { uid: 'v1', userData: { company_code: cc, role: 'viewer' } };
    await expect(updateLetterOfCredit(testDb.db, viewerActor, lcId, { rev: 1, amount: '1' }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(true);
    await expect(updateLetterOfCredit(testDb.db, actor, lcId, { rev: 1, amount: '1' }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canManageWarehouse');
    await expect(updateLetterOfCredit(testDb.db, actor, lcId, { rev: 1, amount: '1' }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockResolvedValue(true);
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: false });
    await expect(updateLetterOfCredit(testDb.db, actor, lcId, { rev: 1, amount: '1' }))
      .rejects.toMatchObject({ code: 'NOT_OPEN' });

    expect(testDb.writes.length).toBe(writesBefore);
  });
});
