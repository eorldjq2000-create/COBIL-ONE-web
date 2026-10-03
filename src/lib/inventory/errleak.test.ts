import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { QcHoldInsufficientError, assertAvailable } from './availableQty';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'mock-ts') },
}));

import { GET as getApprovalDoc } from '@/app/api/approval/doc/route';
import { POST as postStockAdjust } from '@/app/api/inventory/stock-adjust/route';
import { POST as postBranchTransfer } from '@/app/api/warehouse/branch-transfer/route';

describe('ERR-LEAK guard prevention tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const createMockDb = (rejectError?: unknown) => {
    const docRef: Record<string, unknown> = {};
    const colRef = {
      doc: vi.fn(() => docRef),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
    };
    docRef.collection = vi.fn(() => colRef);
    docRef.get = vi.fn().mockRejectedValue(rejectError);

    return {
      collection: vi.fn(() => colRef),
      runTransaction: vi.fn(async () => {
        if (rejectError) throw rejectError;
      }),
    };
  };

  describe('QcHoldInsufficientError publicMessage', () => {
    it('generates publicMessage correctly on error creation', () => {
      const err = new QcHoldInsufficientError('internal details', 5, 3, 10);
      expect(err.status).toBe(409);
      expect(err.code).toBe('QC_HOLD_INSUFFICIENT');
      expect(err.publicMessage).toBe('검사 보류 5개를 제외한 가용 수량 3개보다 많이 요청했습니다.');
    });

    it('assertAvailable sets publicMessage when throwing QcHoldInsufficientError', () => {
      let caught: unknown = null;
      try {
        assertAvailable({ quantity: 10, qc_hold_qty: 4 }, 7);
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(QcHoldInsufficientError);
      const qcErr = caught as QcHoldInsufficientError;
      expect(qcErr.publicMessage).toBe('검사 보류 4개를 제외한 가용 수량 6개보다 많이 요청했습니다.');
    });
  });

  describe('stock-adjust error leak prevention', () => {
    it('returns 409 and publicMessage on QcHoldInsufficientError', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', is_approved: true },
      });
      const qcErr = new QcHoldInsufficientError('internal-db-path-leaked', 5, 2, 8);
      mocks.getAdminDb.mockReturnValue(createMockDb(qcErr));

      const req = new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({ listId: 'L1', materialCode: 'M1', qty: 8, type: 'OUT' }),
      });
      const res = await postStockAdjust(req);
      const json = await res.json();

      expect(res.status).toBe(409);
      expect(json.code).toBe('QC_HOLD_INSUFFICIENT');
      expect(json.error).toBe('검사 보류 5개를 제외한 가용 수량 2개보다 많이 요청했습니다.');
      expect(JSON.stringify(json)).not.toContain('internal-db-path-leaked');
    });

    it('does not leak error message on unrelated 409 error', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', is_approved: true },
      });
      const unrelated409 = Object.assign(new Error('secret-db-path'), { status: 409 });
      mocks.getAdminDb.mockReturnValue(createMockDb(unrelated409));

      const req = new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({ listId: 'L1', materialCode: 'M1', qty: 8, type: 'OUT' }),
      });
      const res = await postStockAdjust(req);
      const json = await res.json();

      expect(res.status).toBe(500);
      expect(JSON.stringify(json)).not.toContain('secret-db-path');
    });
  });

  describe('branch-transfer error leak prevention', () => {
    it('returns 409 and publicMessage on QcHoldInsufficientError', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A' },
      });
      const qcErr = new QcHoldInsufficientError('sensitive-schema-error', 3, 1, 5);
      mocks.getAdminDb.mockReturnValue(createMockDb(qcErr));

      const req = new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
        method: 'POST',
        body: JSON.stringify({ fromListId: 'W1', toListId: 'W2', itemId: 'I1', sku_code: 'S1', amount: 5 }),
      });
      const res = await postBranchTransfer(req);
      const json = await res.json();

      expect(res.status).toBe(409);
      expect(json.code).toBe('QC_HOLD_INSUFFICIENT');
      expect(json.error).toBe('검사 보류 3개를 제외한 가용 수량 1개보다 많이 요청했습니다.');
      expect(JSON.stringify(json)).not.toContain('sensitive-schema-error');
    });

    it('does not leak error message on unrelated 409 error', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A' },
      });
      const unrelated409 = Object.assign(new Error('secret-db-path'), { status: 409 });
      mocks.getAdminDb.mockReturnValue(createMockDb(unrelated409));

      const req = new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
        method: 'POST',
        body: JSON.stringify({ fromListId: 'W1', toListId: 'W2', itemId: 'I1', sku_code: 'S1', amount: 5 }),
      });
      const res = await postBranchTransfer(req);
      const json = await res.json();

      expect(res.status).toBe(500);
      expect(JSON.stringify(json)).not.toContain('secret-db-path');
    });
  });

  describe('approval/doc route 500 error leak prevention', () => {
    it('does not leak internal error message on 500 failure', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', is_approved: true, role: 'staff' },
      });
      mocks.getAdminDb.mockReturnValue(createMockDb(new Error('secret-db-path')));

      const req = new NextRequest('http://localhost:3000/api/approval/doc?id=doc-1');
      const res = await getApprovalDoc(req);
      const json = await res.json();

      expect(res.status).toBe(500);
      expect(JSON.stringify(json)).not.toContain('secret-db-path');
    });
  });
});
