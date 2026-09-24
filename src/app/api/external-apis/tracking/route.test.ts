import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  executeAutoGoodsReceipt: vi.fn(),
  getAdminDb: vi.fn(),
  executeResilientApiCall: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/scm/autoGoodsReceipt', () => ({ executeAutoGoodsReceipt: mocks.executeAutoGoodsReceipt }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/external-apis/apiProxy', () => ({ executeResilientApiCall: mocks.executeResilientApiCall }));

import { GET } from './route';

describe('GET /api/external-apis/tracking', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue({
      doc: vi.fn((path: string) => ({
        get: vi.fn().mockResolvedValue(
          path === 'system_config/global_apis'
            ? { data: () => ({ tracking_enabled: true, tracking_api_key: 'test-key' }) }
            : path.includes('PurchaseOrders')
            ? { exists: true, data: () => ({ items: [{ item_id: 'ITEM1', order_qty: 10 }] }) }
            : { exists: false, data: () => ({}) }
        ),
      })),
      collection: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ empty: true }) })) })) })),
    });
  });

  it('토큰 없음 → 401 + executeAutoGoodsReceipt 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await GET(new NextRequest('http://localhost:3000/api/external-apis/tracking?invoice=12345678'));
    expect(res.status).toBe(401);
    expect(mocks.executeAutoGoodsReceipt).not.toHaveBeenCalled();
  });

  it('쿼리 company_code 가 다른 회사여도 토큰 회사로만 처리', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMPANY_AUTH' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.executeAutoGoodsReceipt.mockResolvedValue({ success: true });

    const req = new NextRequest('http://localhost:3000/api/external-apis/tracking?manual_confirm=true&po_id=PO1&item_id=ITEM1&qty=5&company_code=COMPANY_ATTACKER');
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(mocks.executeAutoGoodsReceipt).toHaveBeenCalledWith('COMPANY_AUTH', expect.objectContaining({ purchaseOrderId: 'PO1', orderQuantity: 5 }));
  });

  it('권한 없는 직원 manual_confirm → 403 + 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u2', userData: { company_code: 'COMPANY_AUTH' } });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/external-apis/tracking?manual_confirm=true&po_id=PO1&item_id=ITEM1&qty=5');
    const res = await GET(req);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('canManageWarehouse');
    expect(mocks.executeAutoGoodsReceipt).not.toHaveBeenCalled();
  });

  it.each(['-5', '0', '1.5'])('qty %s → 400 + 0회', async (invalidQty) => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMPANY_AUTH' } });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest(`http://localhost:3000/api/external-apis/tracking?manual_confirm=true&po_id=PO1&item_id=ITEM1&qty=${invalidQty}`);
    const res = await GET(req);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('수량은 1 이상의 정수여야 합니다.');
    expect(mocks.executeAutoGoodsReceipt).not.toHaveBeenCalled();
  });

  it('발주 수량 초과 시 400 + 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMPANY_AUTH' } });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/external-apis/tracking?manual_confirm=true&po_id=PO1&item_id=ITEM1&qty=20');
    const res = await GET(req);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('초과');
    expect(mocks.executeAutoGoodsReceipt).not.toHaveBeenCalled();
  });

  it('권한 있는 직원 manual_confirm → 1회 정상 입고', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMPANY_AUTH' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.executeAutoGoodsReceipt.mockResolvedValue({ receiptId: 'GR-1', purchaseOrderId: 'PO1', status: 'RECEIVED', isInventoryUpdated: true });

    const req = new NextRequest('http://localhost:3000/api/external-apis/tracking?manual_confirm=true&po_id=PO1&item_id=ITEM1&qty=5');
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect((await res.json()).manuallyConfirmed).toBe(true);
    expect(mocks.executeAutoGoodsReceipt).toHaveBeenCalledTimes(1);
  });
});
