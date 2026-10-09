import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockVerifyUser = vi.fn();
vi.mock('@/lib/api-auth', () => ({ verifyUser: (...args: any[]) => mockVerifyUser(...args) }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => ({})) }));
vi.mock('@/utils/auditLogger', () => ({ logAuditAction: vi.fn() }));

const mockCreateLotOffRequest = vi.fn();
const mockApproveLotOffRequest = vi.fn();
vi.mock('@/services/inventory/lotOffRequests', () => ({
  createLotOffRequest: (...args: any[]) => mockCreateLotOffRequest(...args),
  approveLotOffRequest: (...args: any[]) => mockApproveLotOffRequest(...args),
}));

import { POST as createRequestRoute } from './route';
import { POST as approveRoute } from './[id]/approve/route';

describe('off-requests routes (요청 및 승인)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const postOffReq = (body: any) =>
    createRequestRoute(new NextRequest('http://localhost/api/inventory/lots/settings/off-requests', {
      method: 'POST',
      body: JSON.stringify(body),
    }));

  const postApprove = (id: string) =>
    approveRoute(new NextRequest(`http://localhost/api/inventory/lots/settings/off-requests/${id}/approve`, {
      method: 'POST',
    }), { params: Promise.resolve({ id }) });

  describe('POST /api/inventory/lots/settings/off-requests', () => {
    it('1인 회사(관리자 1명) 403 LOT_OFF_SINGLE_ADMIN (문서 0)', async () => {
      mockVerifyUser.mockResolvedValue({ uid: 'u-solo', userData: { role: 'master', company_code: 'COMP-SOLO' } });
      mockCreateLotOffRequest.mockRejectedValueOnce(Object.assign(new Error('LOT_OFF_SINGLE_ADMIN'), { status: 403, code: 'LOT_OFF_SINGLE_ADMIN' }));

      const res = await postOffReq({ list_id: 'W1', item_id: 'I1', change: 'LOT_OFF' });
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe('LOT_OFF_SINGLE_ADMIN');
    });

    it('D17 이유로 차단 시 409 LOT_OFF_BLOCKED 및 reasons 반환', async () => {
      mockVerifyUser.mockResolvedValue({ uid: 'u-admin1', userData: { role: 'admin', company_code: 'COMP-A' } });
      mockCreateLotOffRequest.mockRejectedValueOnce(Object.assign(new Error('LOT_OFF_BLOCKED'), {
        status: 409, code: 'LOT_OFF_BLOCKED', reasons: [{ warehouse: 'W1', kind: 'QUANTITY', n: 10 }],
      }));

      const res = await postOffReq({ list_id: 'W1', item_id: 'I1', change: 'LOT_OFF' });
      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.error).toBe('LOT_OFF_BLOCKED');
      expect(data.reasons).toEqual([{ warehouse: 'W1', kind: 'QUANTITY', n: 10 }]);
    });

    it('통과 시 200 { success: true, request_id: "req-123" }', async () => {
      mockVerifyUser.mockResolvedValue({ uid: 'u-admin1', userData: { role: 'admin', company_code: 'COMP-A' } });
      mockCreateLotOffRequest.mockResolvedValueOnce({ request_id: 'req-123' });

      const res = await postOffReq({ list_id: 'W1', item_id: 'I1', change: 'LOT_OFF' });
      expect(res.status).toBe(200);
      expect((await res.json()).request_id).toBe('req-123');
    });
  });

  describe('POST /api/inventory/lots/settings/off-requests/[id]/approve', () => {
    it('요청자 = 승인자 본인 승인 시 403 SECOND_APPROVER_REQUIRED', async () => {
      mockVerifyUser.mockResolvedValue({ uid: 'u-admin1', userData: { role: 'admin', company_code: 'COMP-A' } });
      mockApproveLotOffRequest.mockRejectedValueOnce(Object.assign(new Error('SECOND_APPROVER_REQUIRED'), { status: 403, code: 'SECOND_APPROVER_REQUIRED' }));

      const res = await postApprove('req-1');
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe('SECOND_APPROVER_REQUIRED');
    });

    it('승인 시점에 활성 관리자가 1명으로 감소 시 409 LOT_OFF_APPROVER_INVALID', async () => {
      mockVerifyUser.mockResolvedValue({ uid: 'u-admin2', userData: { role: 'admin', company_code: 'COMP-A' } });
      mockApproveLotOffRequest.mockRejectedValueOnce(Object.assign(new Error('LOT_OFF_APPROVER_INVALID'), { status: 409, code: 'LOT_OFF_APPROVER_INVALID' }));

      const res = await postApprove('req-1');
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe('LOT_OFF_APPROVER_INVALID');
    });

    it('동시 승인 2건 → 두 번째 호출은 409 INVALID_REQUEST_STATUS', async () => {
      mockVerifyUser.mockResolvedValue({ uid: 'u-admin2', userData: { role: 'admin', company_code: 'COMP-A' } });
      mockApproveLotOffRequest.mockRejectedValueOnce(Object.assign(new Error('INVALID_REQUEST_STATUS'), { status: 409, code: 'INVALID_REQUEST_STATUS' }));

      const res = await postApprove('req-1');
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe('INVALID_REQUEST_STATUS');
    });

    it('정상 승인 시 200 { success: true, updated: n }', async () => {
      mockVerifyUser.mockResolvedValue({ uid: 'u-admin2', userData: { role: 'admin', company_code: 'COMP-A' } });
      mockApproveLotOffRequest.mockResolvedValueOnce({ updated: 2 });

      const res = await postApprove('req-1');
      expect(res.status).toBe(200);
      expect((await res.json()).updated).toBe(2);
    });
  });

  describe('LOT_OFF 및 FOOD_OFF 쓰기 키 단언', () => {
    function setupApproveMocks(change: 'LOT_OFF' | 'FOOD_OFF') {
      const updates: any[] = [];
      const mockTx = {
        get: vi.fn(async (target: any) => {
          if (target._kind === 'reqDoc') return { exists: true, data: () => ({ status: 'PENDING', requested_by: 'u-1', change, sku_code: 'SKU-1' }) };
          if (target._kind === 'userDoc') return { exists: true, data: () => ({ role: 'admin', is_approved: true }) };
          if (target._kind === 'usersQuery') return { docs: [{ data: () => ({ role: 'admin', is_approved: true }) }, { data: () => ({ role: 'master', is_approved: true }) }] };
          if (target._kind === 'listsColl') return { docs: [{ id: 'W1' }] };
          if (target._kind === 'itemsQuery') return { docs: [{ id: 'I1', ref: { id: 'I1' }, data: () => ({ sku_code: 'SKU-1', quantity: 0, lot_assigned_qty: 0, lot_legacy_open: 0 }) }] };
          return { docs: [] };
        }),
        update: vi.fn((ref, patch) => updates.push({ ref, patch })),
      };

      const mockDbInstance = {
        collection: (col: string) => {
          if (col === 'Users') return { doc: () => ({ _kind: 'userDoc' }), where: () => ({ _kind: 'usersQuery' }) };
          return {
            doc: () => ({
              collection: (sub: string) => {
                if (sub === 'LotSettingRequests') return { doc: () => ({ _kind: 'reqDoc' }) };
                if (sub === 'Lists') return { _kind: 'listsColl', doc: () => ({ collection: () => ({ where: () => ({ _kind: 'itemsQuery' }) }) }) };
                return { where: () => ({ docs: [] }) };
              },
            }),
          };
        },
        runTransaction: async (cb: any) => cb(mockTx),
      };

      return { mockDbInstance, updates };
    }

    it('LOT_OFF: lot_tracked=false, is_food=false 둘 다 쓰기', async () => {
      const { approveLotOffRequest: realApprove } = await vi.importActual<typeof import('@/services/inventory/lotOffRequests')>('@/services/inventory/lotOffRequests');
      const { mockDbInstance, updates } = setupApproveMocks('LOT_OFF');
      await realApprove(mockDbInstance, { uid: 'u-2', company_code: 'COMP-A', role: 'admin' }, 'req-1');

      const itemUpdate = updates.find((u) => u.patch.lot_tracked !== undefined);
      expect(itemUpdate).toBeDefined();
      expect(itemUpdate.patch.lot_tracked).toBe(false);
      expect(itemUpdate.patch.is_food).toBe(false);
    });

    it('FOOD_OFF: is_food=false 만 쓰고 lot_tracked 는 변경하지 않음', async () => {
      const { approveLotOffRequest: realApprove } = await vi.importActual<typeof import('@/services/inventory/lotOffRequests')>('@/services/inventory/lotOffRequests');
      const { mockDbInstance, updates } = setupApproveMocks('FOOD_OFF');
      await realApprove(mockDbInstance, { uid: 'u-2', company_code: 'COMP-A', role: 'admin' }, 'req-1');

      const itemUpdate = updates.find((u) => u.patch.is_food !== undefined && u.patch.status === undefined);
      expect(itemUpdate).toBeDefined();
      expect(itemUpdate.patch.is_food).toBe(false);
      expect(itemUpdate.patch).not.toHaveProperty('lot_tracked');
    });
  });
});
