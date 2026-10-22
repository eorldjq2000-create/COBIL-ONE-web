import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { createLetterOfCredit } from './lcCreate';
import { lcIdOf } from '@/lib/trade/lcInput';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

const mocks = vi.hoisted(() => ({
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

const validBody = {
  lc_number: 'LC-001', issuing_bank: 'Bank A', applicant: 'App B', beneficiary: 'Ben C',
  port_of_loading: 'Busan', port_of_discharge: 'Tokyo',
  latest_shipment_date: '2026-11-01', expiry_date: '2026-11-15', amount: '50000', currency: 'USD',
};

describe('lcCreate', () => {
  const cc = 'COMP_A';
  const actor = { uid: 'u_sales', userData: { company_code: cc, role: 'member', branch_uid: 'br_01' } };
  let testDb: ReturnType<typeof makeTradeTestDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    testDb = makeTradeTestDb();
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    testDb.seed(`Companies/${cc}`, {});
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  it('creates LC normally with status 201, idempotency and correct doc', async () => {
    const key = 'idem_key_1234567890123456';
    const nowMs = 1700000000000;
    const res = await createLetterOfCredit(testDb.db, actor, validBody, key, { nowMs });

    expect(res.status).toBe(201);
    const expectedId = lcIdOf(cc, 'LC-001');
    expect(res.body.lc.id).toBe(expectedId);
    expect(res.body.lc.lc_number).toBe('LC-001');
    expect(res.body.lc.rev).toBe(1);
    expect(res.body.lc.archived_at).toBeNull();
    expect((res.body.lc as any).branch_uid).toBeUndefined();
    expect((res.body.lc as any).request_hash).toBeUndefined();

    const stored = testDb.read(`Companies/${cc}/LettersOfCredit/${expectedId}`);
    expect(stored.branch_uid).toBe('br_01');
    expect(stored.created_by).toBe('u_sales');
    expect(stored.created_at).toBe(nowMs);

    expect(testDb.writes.filter((w) => w.startsWith('set:Companies/' + cc + '/TradeIdempotency/')).length).toBe(1);
  });

  it('supports LC number with slash', async () => {
    const key = 'idem_key_slash_012345678';
    const res = await createLetterOfCredit(testDb.db, actor, { ...validBody, lc_number: 'LC/2026/001' }, key);
    expect(res.status).toBe(201);
    expect(res.body.lc.id).toBe(lcIdOf(cc, 'LC/2026/001'));
  });

  it('treats lower and upper case LC number identically (409 LC_EXISTS)', async () => {
    const key1 = 'idem_key_lower_123456789';
    const key2 = 'idem_key_upper_123456789';
    await createLetterOfCredit(testDb.db, actor, { ...validBody, lc_number: 'lc-001' }, key1);
    const writesBefore = testDb.writes.length;

    await expect(createLetterOfCredit(testDb.db, actor, { ...validBody, lc_number: 'LC-001' }, key2))
      .rejects.toMatchObject({ code: 'LC_EXISTS' });
    expect(testDb.writes.length).toBe(writesBefore);
  });

  it('handles concurrent calls with same LC number: 1 succeeds, 1 rejects', async () => {
    const p1 = createLetterOfCredit(testDb.db, actor, validBody, 'idem_concurrent_1111111');
    const p2 = createLetterOfCredit(testDb.db, actor, validBody, 'idem_concurrent_2222222');
    const results = await Promise.allSettled([p1, p2]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ code: 'LC_EXISTS' });
  });

  it('replays same key with same body as 200 with 0 extra writes', async () => {
    const key = 'idem_replay_123456789012';
    const first = await createLetterOfCredit(testDb.db, actor, validBody, key);
    expect(first.status).toBe(201);
    const writesBefore = testDb.writes.length;

    const second = await createLetterOfCredit(testDb.db, actor, validBody, key);
    expect(second.status).toBe(200);
    expect(second.body.lc.id).toBe(first.body.lc.id);
    expect(testDb.writes.length).toBe(writesBefore);
  });

  it('rejects same key with different body with 409 IDEMPOTENCY_MISMATCH', async () => {
    const key = 'idem_mismatch_1234567890';
    await createLetterOfCredit(testDb.db, actor, validBody, key);
    const writesBefore = testDb.writes.length;

    await expect(createLetterOfCredit(testDb.db, actor, { ...validBody, amount: '99999' }, key))
      .rejects.toMatchObject({ code: 'IDEMPOTENCY_MISMATCH' });
    expect(testDb.writes.length).toBe(writesBefore);
  });

  it('isolates idempotency across different companies', async () => {
    const key = 'idem_shared_123456789012';
    testDb.seed('Companies/COMP_B', {});
    const actorB = { uid: 'u_b', userData: { company_code: 'COMP_B', role: 'master' } };

    const resA = await createLetterOfCredit(testDb.db, actor, validBody, key);
    const resB = await createLetterOfCredit(testDb.db, actorB, validBody, key);
    expect(resA.status).toBe(201);
    expect(resB.status).toBe(201);
    expect(resA.body.lc.id).not.toBe(resB.body.lc.id);
  });

  it('rejects invalid idempotency keys with 0 writes', async () => {
    for (const bad of ['short_12345', 'a'.repeat(65), 'spaced key 12345678', '']) {
      const writesBefore = testDb.writes.length;
      await expect(createLetterOfCredit(testDb.db, actor, validBody, bad)).rejects.toMatchObject({ code: 'INVALID_IDEMPOTENCY_KEY' });
      expect(testDb.writes.length).toBe(writesBefore);
    }
  });

  it('enforces permissions and feature flag with 0 writes', async () => {
    const key = 'idem_perm_12345678901234';
    const viewerActor = { uid: 'v1', userData: { company_code: cc, role: 'viewer' } };
    await expect(createLetterOfCredit(testDb.db, viewerActor, validBody, key)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(true);
    await expect(createLetterOfCredit(testDb.db, actor, validBody, key)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canManageWarehouse');
    await expect(createLetterOfCredit(testDb.db, actor, validBody, key)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockResolvedValue(true);
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: false });
    await expect(createLetterOfCredit(testDb.db, actor, validBody, key)).rejects.toMatchObject({ code: 'NOT_OPEN' });
  });

  it('ignores client branch_uid in body and respects intervening commits', async () => {
    const key = 'idem_branch_123456789012';
    const res = await createLetterOfCredit(testDb.db, actor, { ...validBody, branch_uid: 'EVIL_BRANCH' }, key);
    expect(res.status).toBe(201);
    const stored = testDb.read(`Companies/${cc}/LettersOfCredit/${res.body.lc.id}`);
    expect(stored.branch_uid).toBe('br_01');

    const key2 = 'idem_intervene_123456789';
    testDb.beforeNextTx(() => {
      testDb.seed(`Companies/${cc}/LettersOfCredit/${lcIdOf(cc, 'LC-RACE')}`, { rev: 1 });
    });
    await expect(createLetterOfCredit(testDb.db, actor, { ...validBody, lc_number: 'LC-RACE' }, key2))
      .rejects.toMatchObject({ code: 'LC_EXISTS' });
  });

  it('handles replay when LC was subsequently deleted -> 404 LC_NOT_FOUND', async () => {
    const key = 'idem_del_123456789012345';
    const res = await createLetterOfCredit(testDb.db, actor, validBody, key);
    expect(res.status).toBe(201);

    (testDb.db as any).docs.delete(`Companies/${cc}/LettersOfCredit/${res.body.lc.id}`);
    await expect(createLetterOfCredit(testDb.db, actor, validBody, key)).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
  });
});
