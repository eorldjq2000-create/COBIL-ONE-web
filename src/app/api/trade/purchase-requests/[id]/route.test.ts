import { describe, it, expect, vi, beforeEach } from 'vitest';

process.env.FIREBASE_PRIVATE_KEY = 'mock-key';
process.env.FIREBASE_CLIENT_EMAIL = 'mock@test.com';
process.env.FIREBASE_PROJECT_ID = 'test-project';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  getAdminApp: vi.fn(),
}));

import { GET, PATCH, DELETE } from './route';
import { NextRequest } from 'next/server';
import * as apiAuth from '@/lib/api-auth';
import * as firebaseAdmin from '@/lib/firebase-admin';
import * as companyItemsModule from '@/lib/inventory/companyItems';
import * as permissionsModule from '@/utils/permissions';

describe('API /api/trade/purchase-requests/[id] route tests', () => {
  const company_code = 'CORP_001';
  const uid = 'user_me';
  const otherUid = 'user_other';
  let mockUpdate: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdate = vi.fn();
  });

  const setupMockDb = (targetDoc: any, approvalDoc: any = null) => {
    vi.spyOn(firebaseAdmin, 'getAdminDb').mockReturnValue({
      collection: (colName: string) => {
        if (colName === 'Companies') {
          return {
            doc: (docCc: string) => ({
              get: async () => ({ exists: true, data: () => ({ branch_isolation: false }) }),
              collection: (subCol: string) => ({
                doc: (docId: string) => {
                  if (subCol === 'PurchaseRequests') {
                    return {
                      get: async () => ({
                        exists: targetDoc !== null,
                        id: docId,
                        data: () => targetDoc,
                      }),
                      update: mockUpdate,
                    };
                  }
                  if (subCol === 'Approvals') {
                    return {
                      get: async () => ({
                        exists: approvalDoc !== null,
                        id: docId,
                        data: () => approvalDoc,
                      }),
                    };
                  }
                  return { get: async () => ({ exists: false }) };
                },
              }),
            }),
          };
        }
        return {} as any;
      },
    } as any);
  };

  describe('GET [id]', () => {
    it('타인 건 일반 사용자 조회 시 403 거절 및 쓰기 0', async () => {
      vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
        status: 200,
        uid,
        userData: { company_code, role: 'staff' },
      } as any);
      vi.spyOn(permissionsModule, 'checkWritePermission').mockResolvedValue(false);
      setupMockDb({ id: 'PR_1', created_by: otherUid, status: 'DRAFT' });

      const req = new NextRequest('http://localhost/api/trade/purchase-requests/PR_1', { method: 'GET' });
      const res = await GET(req, { params: Promise.resolve({ id: 'PR_1' }) });
      expect(res.status).toBe(403);
      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });

  describe('PATCH [id]', () => {
    it('타인 DRAFT 수정 시도 시 403 거절 및 쓰기 0', async () => {
      vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
        status: 200,
        uid,
        userData: { company_code, role: 'staff' },
      } as any);
      setupMockDb({ id: 'PR_2', created_by: otherUid, status: 'DRAFT', items: [] });

      const req = new NextRequest('http://localhost/api/trade/purchase-requests/PR_2', {
        method: 'PATCH',
        body: JSON.stringify({ title: '해킹수정' }),
      });
      const res = await PATCH(req, { params: Promise.resolve({ id: 'PR_2' }) });
      expect(res.status).toBe(403);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('상신 후(status !== DRAFT) PATCH 시도 시 409 거절 및 쓰기 0', async () => {
      vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
        status: 200,
        uid,
        userData: { company_code, role: 'staff' },
      } as any);
      setupMockDb({ id: 'PR_3', created_by: uid, status: 'PENDING_APPROVAL', items: [] });

      const req = new NextRequest('http://localhost/api/trade/purchase-requests/PR_3', {
        method: 'PATCH',
        body: JSON.stringify({ title: '상신후수정' }),
      });
      const res = await PATCH(req, { params: Promise.resolve({ id: 'PR_3' }) });
      expect(res.status).toBe(409);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('본인 DRAFT 정상 수정 성공', async () => {
      vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
        status: 200,
        uid,
        userData: { company_code, role: 'staff' },
      } as any);
      vi.spyOn(companyItemsModule, 'listCompanyItems').mockResolvedValue([
        { id: 'i1', listId: 'wh1', ref: {} as any, data: { item_name: '부품A' } },
      ]);
      setupMockDb({ id: 'PR_4', created_by: uid, status: 'DRAFT', items: [] });

      const req = new NextRequest('http://localhost/api/trade/purchase-requests/PR_4', {
        method: 'PATCH',
        body: JSON.stringify({ title: '정상수정', items: [{ item_id: 'i1', quantity: 3 }] }),
      });
      const res = await PATCH(req, { params: Promise.resolve({ id: 'PR_4' }) });
      expect(res.status).toBe(200);
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ title: '정상수정', items: expect.any(Array) })
      );
    });
  });

  describe('DELETE [id]', () => {
    it('타인 DRAFT 삭제 시도 시 403 거절 및 쓰기 0', async () => {
      vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
        status: 200,
        uid,
        userData: { company_code, role: 'staff' },
      } as any);
      vi.spyOn(permissionsModule, 'checkWritePermission').mockResolvedValue(false);
      setupMockDb({ id: 'PR_5', created_by: otherUid, status: 'DRAFT' });

      const req = new NextRequest('http://localhost/api/trade/purchase-requests/PR_5', { method: 'DELETE' });
      const res = await DELETE(req, { params: Promise.resolve({ id: 'PR_5' }) });
      expect(res.status).toBe(403);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('본인 DRAFT 취소(CANCELED) 성공', async () => {
      vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
        status: 200,
        uid,
        userData: { company_code, role: 'staff' },
      } as any);
      vi.spyOn(permissionsModule, 'checkWritePermission').mockResolvedValue(false);
      setupMockDb({ id: 'PR_6', created_by: uid, status: 'DRAFT' });

      const req = new NextRequest('http://localhost/api/trade/purchase-requests/PR_6', { method: 'DELETE' });
      const res = await DELETE(req, { params: Promise.resolve({ id: 'PR_6' }) });
      expect(res.status).toBe(200);
      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'CANCELED', canceled_by: uid }));
    });
  });
});
