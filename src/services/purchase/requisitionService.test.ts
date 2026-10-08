import { describe, it, expect, vi, beforeEach } from 'vitest';

process.env.FIREBASE_PRIVATE_KEY = 'mock-key';
process.env.FIREBASE_CLIENT_EMAIL = 'mock@test.com';
process.env.FIREBASE_PROJECT_ID = 'test-project';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  getAdminApp: vi.fn(),
}));

import {
  validateAndEnrichItems,
  createPurchaseRequest,
  updatePurchaseRequest,
  cancelPurchaseRequest,
  deriveEffectiveStatus,
} from './requisitionService';
import * as companyItemsModule from '@/lib/inventory/companyItems';
import * as docCountersModule from '@/lib/counters/docCounters';

describe('requisitionService unit tests', () => {
  const company_code = 'CORP_TEST';
  const uid = 'user_123';
  const otherUid = 'user_other';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('validateAndEnrichItems', () => {
    it('존재하지 않는 품목 및 삭제된 품목은 400 RequisitionError를 던진다', async () => {
      vi.spyOn(companyItemsModule, 'listCompanyItems').mockResolvedValue([
        { id: 'item_1', listId: 'WH_1', ref: {} as any, data: { item_name: '정상품목', is_deleted: false } },
        { id: 'item_deleted', listId: 'WH_1', ref: {} as any, data: { item_name: '삭제품목', is_deleted: true } },
      ]);
      const mockDb = {} as any;

      await expect(
        validateAndEnrichItems(mockDb, company_code, [{ item_id: 'item_ghost', quantity: 1 }])
      ).rejects.toMatchObject({ status: 400, code: 'ITEM_NOT_FOUND' });

      await expect(
        validateAndEnrichItems(mockDb, company_code, [{ item_id: 'item_deleted', quantity: 1 }])
      ).rejects.toMatchObject({ status: 400, code: 'ITEM_NOT_FOUND' });
    });

    it('실존 품목의 이름은 서버 값으로 덮어쓴다', async () => {
      vi.spyOn(companyItemsModule, 'listCompanyItems').mockResolvedValue([
        { id: 'item_1', listId: 'WH_1', ref: {} as any, data: { item_name: '서버이름-A' } },
      ]);
      const mockDb = {} as any;
      const res = await validateAndEnrichItems(mockDb, company_code, [
        { item_id: 'item_1', item_name: '클라이언트조작이름', quantity: 5 },
      ]);
      expect(res[0].item_name).toBe('서버이름-A');
    });
  });

  describe('createPurchaseRequest', () => {
    it('정상 DRAFT 생성 및 멱등키 재호출 처리', async () => {
      vi.spyOn(companyItemsModule, 'listCompanyItems').mockResolvedValue([
        { id: 'item_1', listId: 'WH_1', ref: {} as any, data: { item_name: '부품' } },
      ]);
      vi.spyOn(docCountersModule, 'generateDocNumber').mockResolvedValue('PR-202610-00001');

      let savedDoc: any = null;
      const mockDocRef = {
        get: vi.fn().mockImplementation(async () => ({
          exists: savedDoc !== null,
          data: () => savedDoc,
          id: 'PR_key1',
        })),
        set: vi.fn().mockImplementation(async (d) => { savedDoc = d; }),
      };
      const mockDb = {
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({
            collection: vi.fn().mockReturnValue({
              doc: vi.fn().mockReturnValue(mockDocRef),
            }),
          }),
        }),
      } as any;

      const user = { branch_uid: 'BR_BUSAN', user_name: '홍길동' };
      const res1 = await createPurchaseRequest({
        db: mockDb,
        company_code,
        idempotencyKey: 'key1',
        payload: { title: '요청1', needed_by: '2026-10-30', items: [{ item_id: 'item_1', quantity: 2 }] },
        user,
        uid,
      });

      expect(res1.idempotent).toBe(false);
      expect(res1.doc.status).toBe('DRAFT');
      expect(res1.doc.branch_uid).toBe('BR_BUSAN');
      expect(res1.doc.created_by).toBe(uid);

      const res2 = await createPurchaseRequest({
        db: mockDb,
        company_code,
        idempotencyKey: 'key1',
        payload: { title: '다른제목', needed_by: '2026-10-30', items: [{ item_id: 'item_1', quantity: 2 }] },
        user,
        uid,
      });
      expect(res2.idempotent).toBe(true);
      expect(res2.doc.title).toBe('요청1');
    });
  });

  describe('updatePurchaseRequest & cancelPurchaseRequest 권한 검증', () => {
    it('타인 DRAFT 수정 시 403, 상신 후 수정 시 409', async () => {
      const draftDoc = { id: 'PR_1', created_by: uid, status: 'DRAFT', items: [] };
      const otherDraft = { id: 'PR_2', created_by: otherUid, status: 'DRAFT', items: [] };
      const pendingDoc = { id: 'PR_3', created_by: uid, status: 'PENDING_APPROVAL', items: [] };

      const createMockDb = (target: any) => {
        return {
          collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({
            get: async () => ({ exists: true, data: () => target }),
            update: vi.fn(),
          }) }) }) }),
        } as any;
      };

      await expect(
        updatePurchaseRequest({ db: createMockDb(otherDraft), company_code, id: 'PR_2', payload: { title: '수정' }, uid })
      ).rejects.toMatchObject({ status: 403 });

      await expect(
        updatePurchaseRequest({ db: createMockDb(pendingDoc), company_code, id: 'PR_3', payload: { title: '수정' }, uid })
      ).rejects.toMatchObject({ status: 409 });
    });

    it('취소 권한: DRAFT 본인 또는 관리자의 APPROVED 취소만 허용', async () => {
      const draftDoc = { id: 'PR_1', created_by: uid, status: 'DRAFT' };
      const approvedDoc = { id: 'PR_2', created_by: otherUid, status: 'PENDING_APPROVAL', approval_id: 'app_1' };
      const otherDraft = { id: 'PR_3', created_by: otherUid, status: 'DRAFT' };

      const updateMock = vi.fn();
      const createMockDb = (target: any) => {
        return {
          collection: (_c: string) => ({
            doc: (_d: string) => ({
              collection: (subCol: string) => ({
                doc: (_subDocId: string) => ({
                  get: async () => {
                    if (subCol === 'Approvals') return { exists: true, data: () => ({ status: 'APPROVED' }) };
                    return { exists: true, data: () => target };
                  },
                  update: updateMock,
                }),
              }),
            }),
          }),
        } as any;
      };

      await cancelPurchaseRequest({ db: createMockDb(draftDoc), company_code, id: 'PR_1', uid, isWarehouseManager: false });
      expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'CANCELED' }));

      await cancelPurchaseRequest({ db: createMockDb(approvedDoc), company_code, id: 'PR_2', uid, isWarehouseManager: true });
      expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'CANCELED' }));

      await expect(
        cancelPurchaseRequest({ db: createMockDb(otherDraft), company_code, id: 'PR_3', uid, isWarehouseManager: false })
      ).rejects.toMatchObject({ status: 403 });
    });
  });

  describe('deriveEffectiveStatus', () => {
    it('결재 상태를 정확히 파생하고 누락 시 APPROVAL_MISSING 반환', () => {
      expect(deriveEffectiveStatus('DRAFT', null, false)).toBe('DRAFT');
      expect(deriveEffectiveStatus('CANCELED', null, false)).toBe('CANCELED');
      expect(deriveEffectiveStatus('PENDING_APPROVAL', null, true)).toBe('APPROVAL_MISSING');
      expect(deriveEffectiveStatus('PENDING_APPROVAL', { status: 'APPROVED' }, true)).toBe('APPROVED');
      expect(deriveEffectiveStatus('PENDING_APPROVAL', { status: 'REJECTED' }, true)).toBe('REJECTED');
      expect(deriveEffectiveStatus('PENDING_APPROVAL', { status: 'WITHDRAWN' }, true)).toBe('WITHDRAWN');
      expect(deriveEffectiveStatus('PENDING_APPROVAL', { status: 'PENDING' }, true)).toBe('PENDING_APPROVAL');
    });
  });
});
