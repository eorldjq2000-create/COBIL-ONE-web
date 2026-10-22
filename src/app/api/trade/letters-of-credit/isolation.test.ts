import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from '@/services/trade/testing/tradeTestDb';
import { listLettersOfCredit } from '@/services/trade/lcList';
import { createLetterOfCredit } from '@/services/trade/lcCreate';
import { updateLetterOfCredit } from '@/services/trade/lcUpdate';
import { deleteLetterOfCredit } from '@/services/trade/lcDelete';
import { lcIdOf } from '@/lib/trade/lcInput';

const mocks = vi.hoisted(() => ({
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

const createPayload = {
  lc_number: 'LC-ISO-01', issuing_bank: 'Bank A', applicant: 'App A', beneficiary: 'Ben A',
  port_of_loading: 'Busan', port_of_discharge: 'Tokyo',
  latest_shipment_date: '2026-11-01', expiry_date: '2026-11-15', amount: '10000', currency: 'USD',
};

describe('letters-of-credit isolation and permissions', () => {
  const ccA = 'COMP_A';
  const ccB = 'COMP_B';
  let testDb: ReturnType<typeof makeTradeTestDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    testDb = makeTradeTestDb();
    testDb.seed('SystemSettings/FeatureFlags', { isTradeDocReady: true });
    testDb.seed(`Companies/${ccA}`, {});
    testDb.seed(`Companies/${ccB}`, {});
  });

  describe('5-actor permission matrix across 4 operations', () => {
    it('verifies master and canWriteSales have full access; canViewSales is read-only; others forbidden', async () => {
      const masterActor = { uid: 'u_m', userData: { company_code: ccA, role: 'master' } };
      const writeSalesActor = { uid: 'u_ws', userData: { company_code: ccA, role: 'member' } };
      const viewSalesActor = { uid: 'u_vs', userData: { company_code: ccA, role: 'member' } };
      const warehouseActor = { uid: 'u_wh', userData: { company_code: ccA, role: 'member' } };
      const viewerActor = { uid: 'u_v', userData: { company_code: ccA, role: 'viewer' } };

      // Master actor - all 4 pass
      const c1 = await createLetterOfCredit(testDb.db, masterActor, createPayload, 'idem_matrix_master_1');
      expect(c1.status).toBe(201);
      const lcId = c1.body.lc.id as string;
      expect((await listLettersOfCredit(testDb.db, masterActor)).status).toBe(200);
      expect((await updateLetterOfCredit(testDb.db, masterActor, lcId, { rev: 1, amount: '12000' })).status).toBe(200);
      expect((await deleteLetterOfCredit(testDb.db, masterActor, lcId)).status).toBe(200);

      // canWriteSales - all 4 pass
      mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canWriteSales');
      mocks.checkViewPermission.mockResolvedValue(false);
      const c2 = await createLetterOfCredit(testDb.db, writeSalesActor, { ...createPayload, lc_number: 'LC-WS-01' }, 'idem_matrix_ws_1');
      const wsLcId = c2.body.lc.id as string;
      expect((await listLettersOfCredit(testDb.db, writeSalesActor)).status).toBe(200);
      expect((await updateLetterOfCredit(testDb.db, writeSalesActor, wsLcId, { rev: 1, amount: '15000' })).status).toBe(200);
      expect((await deleteLetterOfCredit(testDb.db, writeSalesActor, wsLcId)).status).toBe(200);

      // Recreate LC for testing read-only / forbidden
      const c3 = await createLetterOfCredit(testDb.db, masterActor, { ...createPayload, lc_number: 'LC-FOR-READ' }, 'idem_matrix_ro_1');
      const roLcId = c3.body.lc.id as string;

      // canViewSales - list passes, others 403 with 0 writes
      mocks.checkWritePermission.mockResolvedValue(false);
      mocks.checkViewPermission.mockResolvedValue(true);
      expect((await listLettersOfCredit(testDb.db, viewSalesActor)).status).toBe(200);
      let writesCount = testDb.writes.length;
      await expect(createLetterOfCredit(testDb.db, viewSalesActor, createPayload, 'idem_vs_bad')).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(updateLetterOfCredit(testDb.db, viewSalesActor, roLcId, { rev: 1, amount: '99' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(deleteLetterOfCredit(testDb.db, viewSalesActor, roLcId)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(testDb.writes.length).toBe(writesCount);

      // Warehouse only - all 4 403
      mocks.checkWritePermission.mockImplementation(async (_u, _c, p) => p === 'canManageWarehouse');
      mocks.checkViewPermission.mockResolvedValue(false);
      writesCount = testDb.writes.length;
      await expect(listLettersOfCredit(testDb.db, warehouseActor)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(createLetterOfCredit(testDb.db, warehouseActor, createPayload, 'idem_wh_bad')).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(updateLetterOfCredit(testDb.db, warehouseActor, roLcId, { rev: 1, amount: '99' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(deleteLetterOfCredit(testDb.db, warehouseActor, roLcId)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(testDb.writes.length).toBe(writesCount);

      // Viewer role - all 4 403
      writesCount = testDb.writes.length;
      await expect(listLettersOfCredit(testDb.db, viewerActor)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(createLetterOfCredit(testDb.db, viewerActor, createPayload, 'idem_v_bad')).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(updateLetterOfCredit(testDb.db, viewerActor, roLcId, { rev: 1, amount: '99' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(deleteLetterOfCredit(testDb.db, viewerActor, roLcId)).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(testDb.writes.length).toBe(writesCount);
    });
  });

  describe('company isolation', () => {
    it('strictly isolates documents and idempotency between Company A and Company B', async () => {
      const actorA = { uid: 'u_a', userData: { company_code: ccA, role: 'master' } };
      const actorB = { uid: 'u_b', userData: { company_code: ccB, role: 'master' } };

      const cB = await createLetterOfCredit(testDb.db, actorB, { ...createPayload, lc_number: 'LC-COMP-B' }, 'shared_key_12345678');
      const idB = cB.body.lc.id as string;

      // Actor A cannot see, update, or delete B's LC
      const listA = await listLettersOfCredit(testDb.db, actorA);
      expect(listA.body.lcs.some((lc) => lc.id === idB)).toBe(false);

      const writesBefore = testDb.writes.length;
      await expect(updateLetterOfCredit(testDb.db, actorA, idB, { rev: 1, amount: '999' })).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
      await expect(deleteLetterOfCredit(testDb.db, actorA, idB)).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
      expect(testDb.writes.length).toBe(writesBefore);

      // Company A can use the exact same idempotency key independently
      const cA = await createLetterOfCredit(testDb.db, actorA, { ...createPayload, lc_number: 'LC-COMP-A' }, 'shared_key_12345678');
      expect(cA.status).toBe(201);
      expect(cA.body.lc.id).not.toBe(idB);
    });
  });

  describe('branch isolation and id traversal protection', () => {
    it('enforces branch isolation when enabled and denies path traversal', async () => {
      testDb.seed(`Companies/${ccA}`, { branch_isolation: true });
      mocks.checkWritePermission.mockResolvedValue(true);
      mocks.checkViewPermission.mockResolvedValue(true);

      const staffBr1 = { uid: 'u_br1', userData: { company_code: ccA, role: 'staff', branch_uid: 'branch_1' } };
      const staffBr2 = { uid: 'u_br2', userData: { company_code: ccA, role: 'staff', branch_uid: 'branch_2' } };

      const c1 = await createLetterOfCredit(testDb.db, staffBr1, { ...createPayload, lc_number: 'LC-BR-1' }, 'idem_br1_key_12345');
      const br1LcId = c1.body.lc.id as string;

      // staffBr2 cannot see, patch, or delete br1's LC
      const listBr2 = await listLettersOfCredit(testDb.db, staffBr2);
      expect(listBr2.body.lcs.some((lc) => lc.id === br1LcId)).toBe(false);

      await expect(updateLetterOfCredit(testDb.db, staffBr2, br1LcId, { rev: 1, amount: '500' })).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
      await expect(deleteLetterOfCredit(testDb.db, staffBr2, br1LcId)).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });

      // Path traversal IDs are rejected with 404
      for (const bad of ['../etc/passwd', '..', '.', '/root', 'LC%2F../test']) {
        await expect(updateLetterOfCredit(testDb.db, staffBr1, bad, { rev: 1, amount: '500' })).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
        await expect(deleteLetterOfCredit(testDb.db, staffBr1, bad)).rejects.toMatchObject({ code: 'LC_NOT_FOUND' });
      }
    });
  });
});
