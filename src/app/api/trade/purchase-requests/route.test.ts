import { describe, it, expect, vi, beforeEach } from 'vitest';

process.env.FIREBASE_PRIVATE_KEY = 'mock-key';
process.env.FIREBASE_CLIENT_EMAIL = 'mock@test.com';
process.env.FIREBASE_PROJECT_ID = 'test-project';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  getAdminApp: vi.fn(),
}));

import { POST, GET } from './route';
import { NextRequest } from 'next/server';
import * as apiAuth from '@/lib/api-auth';
import * as firebaseAdmin from '@/lib/firebase-admin';
import * as companyItemsModule from '@/lib/inventory/companyItems';
import * as docCountersModule from '@/lib/counters/docCounters';
import * as permissionsModule from '@/utils/permissions';

describe('API /api/trade/purchase-requests route tests', () => {
  const company_code = 'CORP_001';
  const uid = 'user_abc';
  let mockSet: any;
  let mockUpdate: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSet = vi.fn();
    mockUpdate = vi.fn();

    vi.spyOn(firebaseAdmin, 'getAdminDb').mockReturnValue({
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue({
            doc: vi.fn().mockReturnValue({
              get: vi.fn().mockResolvedValue({ exists: false, data: () => null }),
              set: mockSet,
              update: mockUpdate,
            }),
            orderBy: vi.fn().mockReturnValue({
              limit: vi.fn().mockReturnValue({
                get: vi.fn().mockResolvedValue({ docs: [] }),
              }),
            }),
          }),
        }),
      }),
    } as any);
  });

  describe('POST /api/trade/purchase-requests', () => {
    it('멱등키 누락 시 400 에러 및 쓰기 0', async () => {
      vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
        status: 200,
        uid,
        userData: { company_code, role: 'staff' },
      } as any);

      const req = new NextRequest('http://localhost/api/trade/purchase-requests', {
        method: 'POST',
        body: JSON.stringify({ title: '요청', needed_by: '2026-10-30', items: [{ item_id: 'i1', quantity: 1 }] }),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
      expect(mockSet).not.toHaveBeenCalled();
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('미존재 item_id 시 400 에러 및 쓰기 0', async () => {
      vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
        status: 200,
        uid,
        userData: { company_code, role: 'staff' },
      } as any);
      vi.spyOn(companyItemsModule, 'listCompanyItems').mockResolvedValue([]);

      const req = new NextRequest('http://localhost/api/trade/purchase-requests', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-ghost' },
        body: JSON.stringify({ title: '요청', needed_by: '2026-10-30', items: [{ item_id: 'ghost_item', quantity: 1 }] }),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
      expect(mockSet).not.toHaveBeenCalled();
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('클라이언트가 status, approval_id, branch_uid 주입 시도해도 서버 기본값 유지', async () => {
      vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
        status: 200,
        uid,
        userData: { company_code, role: 'staff', branch_uid: 'BR_01', user_name: '테스터' },
      } as any);
      vi.spyOn(companyItemsModule, 'listCompanyItems').mockResolvedValue([
        { id: 'i1', listId: 'wh1', ref: {} as any, data: { item_name: '원격부품' } },
      ]);
      vi.spyOn(docCountersModule, 'generateDocNumber').mockResolvedValue('PR-202610-00001');

      const req = new NextRequest('http://localhost/api/trade/purchase-requests', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-inject' },
        body: JSON.stringify({
          title: '보안검증',
          needed_by: '2026-10-30',
          items: [{ item_id: 'i1', quantity: 2 }],
          status: 'APPROVED',
          approval_id: 'app_fake',
          branch_uid: 'HACKED_BRANCH',
          created_by: 'OTHER_UID',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(201);
      expect(mockSet).toHaveBeenCalledTimes(1);
      const savedDoc = mockSet.mock.calls[0][0];
      expect(savedDoc.status).toBe('DRAFT');
      expect(savedDoc.approval_id).toBeNull();
      expect(savedDoc.branch_uid).toBe('BR_01');
      expect(savedDoc.created_by).toBe(uid);
    });
  });

  describe('GET /api/trade/purchase-requests', () => {
    it('일반 사용자 조회 시 본인 건만 필터링되며 DB 쓰기 0', async () => {
      vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
        status: 200,
        uid,
        userData: { company_code, role: 'staff', branch_uid: 'BR_01' },
      } as any);
      vi.spyOn(permissionsModule, 'checkWritePermission').mockResolvedValue(false);

      const docs = [
        { id: 'PR_1', created_by: uid, title: '내 요청', status: 'DRAFT' },
        { id: 'PR_2', created_by: 'other_user', title: '남의 요청', status: 'DRAFT' },
      ];
      vi.spyOn(firebaseAdmin, 'getAdminDb').mockReturnValue({
        collection: () => ({
          doc: () => ({
            get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ branch_isolation: false }) }),
            collection: () => ({
              orderBy: () => ({
                limit: () => ({
                  get: async () => ({ docs: docs.map((d) => ({ id: d.id, data: () => d })) }),
                }),
              }),
            }),
          }),
        }),
      } as any);

      const req = new NextRequest('http://localhost/api/trade/purchase-requests', { method: 'GET' });
      const res = await GET(req);
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.purchase_requests.length).toBe(1);
      expect(json.purchase_requests[0].id).toBe('PR_1');
      expect(mockSet).not.toHaveBeenCalled();
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('결재 문서 삭제 시 APPROVAL_MISSING 파생', async () => {
      vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
        status: 200,
        uid,
        userData: { company_code, role: 'master' },
      } as any);

      const docs = [
        { id: 'PR_1', created_by: uid, status: 'PENDING_APPROVAL', approval_id: 'app_del' },
      ];
      vi.spyOn(firebaseAdmin, 'getAdminDb').mockReturnValue({
        getAll: async () => [{ exists: false, id: 'app_del', data: () => null }],
        collection: () => ({
          doc: () => ({
            get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ branch_isolation: false }) }),
            collection: () => ({
              doc: () => ({ get: async () => ({ exists: false }) }),
              orderBy: () => ({
                limit: () => ({
                  get: async () => ({ docs: docs.map((d) => ({ id: d.id, data: () => d })) }),
                }),
              }),
            }),
          }),
        }),
      } as any);

      const req = new NextRequest('http://localhost/api/trade/purchase-requests', { method: 'GET' });
      const res = await GET(req);
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.purchase_requests[0].effectiveStatus).toBe('APPROVAL_MISSING');
    });
  });
});
