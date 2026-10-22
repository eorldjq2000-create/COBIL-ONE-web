import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { listLettersOfCredit } from './lcList';

const mocks = vi.hoisted(() => ({
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

describe('lcList', () => {
  const cc = 'COMP_A';
  const actor = { uid: 'u_user', userData: { company_code: cc, role: 'member', branch_uid: 'br_01' } };
  let testDb: ReturnType<typeof makeTradeTestDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    testDb = makeTradeTestDb();
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    testDb.seed(`Companies/${cc}`, {});
    mocks.checkWritePermission.mockResolvedValue(false);
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  it('sorts LCs by latest_shipment_date ascending, then lc_number', async () => {
    testDb.seed(`Companies/${cc}/LettersOfCredit/lc-3`, {
      lc_number: 'LC-300', latest_shipment_date: '2026-12-01', archived_at: null, branch_uid: 'br_01',
    });
    testDb.seed(`Companies/${cc}/LettersOfCredit/lc-1`, {
      lc_number: 'LC-100', latest_shipment_date: '2026-11-01', archived_at: null, branch_uid: 'br_01',
    });
    testDb.seed(`Companies/${cc}/LettersOfCredit/lc-2`, {
      lc_number: 'LC-050', latest_shipment_date: '2026-11-01', archived_at: null, branch_uid: 'br_01',
    });

    const res = await listLettersOfCredit(testDb.db, actor);
    expect(res.status).toBe(200);
    expect(res.body.lcs.map((x) => x.lc_number)).toEqual(['LC-050', 'LC-100', 'LC-300']);
    expect(res.body.lcs[0].id).toBe('lc-2');
    expect((res.body.lcs[0] as any).branch_uid).toBeUndefined();
  });

  it('excludes archived LCs, docs without archived_at, and other companies', async () => {
    testDb.seed(`Companies/${cc}/LettersOfCredit/lc-act`, {
      lc_number: 'LC-ACT', latest_shipment_date: '2026-11-01', archived_at: null,
    });
    testDb.seed(`Companies/${cc}/LettersOfCredit/lc-arch`, {
      lc_number: 'LC-ARCH', latest_shipment_date: '2026-10-01', archived_at: 170000000,
    });
    testDb.seed(`Companies/${cc}/LettersOfCredit/lc-missing`, {
      lc_number: 'LC-MISS', latest_shipment_date: '2026-10-01',
    });
    testDb.seed('Companies/COMP_OTHER/LettersOfCredit/lc-other', {
      lc_number: 'LC-OTHER', latest_shipment_date: '2026-11-01', archived_at: null,
    });

    const res = await listLettersOfCredit(testDb.db, actor);
    expect(res.body.lcs.map((x) => x.lc_number)).toEqual(['LC-ACT']);
  });

  it('filters by scope when branch isolation is enabled', async () => {
    testDb.seed(`Companies/${cc}`, { branch_isolation: true });
    testDb.seed(`Companies/${cc}/LettersOfCredit/lc-mine`, {
      lc_number: 'LC-MINE', latest_shipment_date: '2026-11-01', archived_at: null, branch_uid: 'br_01',
    });
    testDb.seed(`Companies/${cc}/LettersOfCredit/lc-other`, {
      lc_number: 'LC-OTHER', latest_shipment_date: '2026-11-01', archived_at: null, branch_uid: 'br_02',
    });
    testDb.seed(`Companies/${cc}/LettersOfCredit/lc-common`, {
      lc_number: 'LC-COMMON', latest_shipment_date: '2026-11-01', archived_at: null, branch_uid: '공통',
    });

    const res = await listLettersOfCredit(testDb.db, { ...actor, userData: { ...actor.userData, role: 'staff' } });
    const numbers = res.body.lcs.map((x) => x.lc_number);
    expect(numbers).toContain('LC-MINE');
    expect(numbers).toContain('LC-COMMON');
    expect(numbers).not.toContain('LC-OTHER');
  });

  it('limits results to first 200 items when 201 items exist', async () => {
    for (let i = 1; i <= 201; i++) {
      const pad = String(i).padStart(4, '0');
      testDb.seed(`Companies/${cc}/LettersOfCredit/lc-${pad}`, {
        lc_number: `LC-${pad}`, latest_shipment_date: '2026-11-01', archived_at: null, branch_uid: 'br_01',
      });
    }

    const res = await listLettersOfCredit(testDb.db, actor);
    expect(res.body.lcs.length).toBe(200);
  });

  it('enforces permissions and feature flag', async () => {
    const viewerActor = { uid: 'v1', userData: { company_code: cc, role: 'viewer' } };
    await expect(listLettersOfCredit(testDb.db, viewerActor)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canManageWarehouse');
    mocks.checkViewPermission.mockResolvedValue(false);
    await expect(listLettersOfCredit(testDb.db, actor)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    mocks.checkViewPermission.mockResolvedValue(true);
    const resV = await listLettersOfCredit(testDb.db, actor);
    expect(resV.status).toBe(200);

    mocks.checkViewPermission.mockResolvedValue(false);
    mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canWriteSales');
    const resW = await listLettersOfCredit(testDb.db, actor);
    expect(resW.status).toBe(200);

    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: false });
    await expect(listLettersOfCredit(testDb.db, actor)).rejects.toMatchObject({ code: 'NOT_OPEN' });
  });
});
