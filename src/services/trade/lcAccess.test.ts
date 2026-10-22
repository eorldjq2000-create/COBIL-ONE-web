import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { parseLcId, resolveLcActor, inScope } from './lcAccess';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

const mocks = vi.hoisted(() => ({
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

describe('lcAccess', () => {
  const cc = 'COMP_A';
  let testDb: ReturnType<typeof makeTradeTestDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    testDb = makeTradeTestDb();
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    testDb.seed(`Companies/${cc}`, {});
  });

  describe('parseLcId', () => {
    it('accepts valid LC ids including %2F, rejects invalid', () => {
      expect(parseLcId('LC-001')).toBe('LC-001');
      expect(parseLcId('LC%2F001')).toBe('LC%2F001');
      expect(parseLcId('a'.repeat(200))).toBe('a'.repeat(200));

      for (const bad of ['', 'a'.repeat(201), '.', '..', '__reserved__', 'a/b', 123, null, undefined]) {
        expect(() => parseLcId(bad)).toThrow(TradeDocError);
      }
    });
  });

  describe('resolveLcActor', () => {
    it('allows master role for both v and sw', async () => {
      const actor = { uid: 'u1', userData: { company_code: cc, role: 'master' } };
      const resV = await resolveLcActor(testDb.db, actor, 'v');
      expect(resV.cc).toBe(cc);
      expect(resV.access.sw).toBe(true);

      const resSw = await resolveLcActor(testDb.db, actor, 'sw');
      expect(resSw.access.sw).toBe(true);
    });

    it('handles canViewSales only -> v passes, sw throws FORBIDDEN', async () => {
      const actor = { uid: 'u2', userData: { company_code: cc, role: 'member' } };
      mocks.checkWritePermission.mockResolvedValue(false);
      mocks.checkViewPermission.mockResolvedValue(true);

      const resV = await resolveLcActor(testDb.db, actor, 'v');
      expect(resV.access.v).toBe(true);
      expect(resV.access.sw).toBe(false);

      await expect(resolveLcActor(testDb.db, actor, 'sw')).rejects.toThrow(TradeDocError);
    });

    it('handles canWriteSales only -> both v and sw pass', async () => {
      const actor = { uid: 'u3', userData: { company_code: cc, role: 'member' } };
      mocks.checkWritePermission.mockImplementation(async (_u, _c, perm) => perm === 'canWriteSales');
      mocks.checkViewPermission.mockResolvedValue(false);

      const resV = await resolveLcActor(testDb.db, actor, 'v');
      expect(resV.access.v).toBe(true);
      expect(resV.access.sw).toBe(true);

      const resSw = await resolveLcActor(testDb.db, actor, 'sw');
      expect(resSw.access.sw).toBe(true);
    });

    it('handles warehouse permission only -> both v and sw throw FORBIDDEN', async () => {
      const actor = { uid: 'u4', userData: { company_code: cc, role: 'member' } };
      mocks.checkWritePermission.mockImplementation(async (_u, _c, perm) => perm === 'canManageWarehouse');
      mocks.checkViewPermission.mockResolvedValue(false);

      await expect(resolveLcActor(testDb.db, actor, 'v')).rejects.toThrow(TradeDocError);
      await expect(resolveLcActor(testDb.db, actor, 'sw')).rejects.toThrow(TradeDocError);
    });

    it('rejects viewer role with FORBIDDEN', async () => {
      const actor = { uid: 'u5', userData: { company_code: cc, role: 'viewer' } };
      await expect(resolveLcActor(testDb.db, actor, 'v')).rejects.toThrow(TradeDocError);
      await expect(resolveLcActor(testDb.db, actor, 'sw')).rejects.toThrow(TradeDocError);
    });

    it('rejects with NOT_OPEN if trade doc feature is turned off', async () => {
      testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: false });
      const actor = { uid: 'u1', userData: { company_code: cc, role: 'master' } };
      await expect(resolveLcActor(testDb.db, actor, 'v')).rejects.toMatchObject({ code: 'NOT_OPEN' });
    });

    it('resolves branch isolation scope for branch users', async () => {
      testDb.seed(`Companies/${cc}`, { branch_isolation: true });
      const actor = { uid: 'u_branch', userData: { company_code: cc, role: 'staff', branch_uid: 'b_seoul' } };
      mocks.checkViewPermission.mockResolvedValue(true);
      const res = await resolveLcActor(testDb.db, actor, 'v');
      expect(res.scope).toEqual(['b_seoul', '공통']);
    });
  });

  describe('inScope', () => {
    it('evaluates scope properly across ALL and branch arrays', () => {
      expect(inScope('ALL', { branch_uid: 'b_any' })).toBe(true);
      expect(inScope(['b_seoul', 'COMMON'], { branch_uid: 'b_seoul' })).toBe(true);
      expect(inScope(['b_seoul', 'COMMON'], { branch_uid: 'b_busan' })).toBe(false);
    });
  });
});
