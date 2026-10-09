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
vi.mock('@/lib/external-apis/apiProxy', () => ({
  executeResilientApiCall: (params: any) => mocks.executeResilientApiCall(params),
}));

import { GET } from './route';

describe('GET /api/external-apis/tracking adapter integration', () => {
  let fetchCalls: string[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    fetchCalls = [];

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user1',
      userData: { company_code: 'COMP_A' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.executeAutoGoodsReceipt.mockResolvedValue({ receiptId: 'GR-1' });

    mocks.executeResilientApiCall.mockImplementation(async (params: any) => {
      const data = await params.fetchFn();
      return { success: true, data, syncStatus: 'SYNCED' };
    });

    mocks.getAdminDb.mockReturnValue({
      doc: vi.fn((path: string) => ({
        get: vi.fn().mockResolvedValue(
          path === 'system_config/global_apis'
            ? {
                data: () => ({
                  tracking_enabled: true,
                  tracking_provider: 'sweettracker',
                  sweettracker_api_key: 'sweet-secret-key',
                }),
              }
            : path.includes('PurchaseOrders')
            ? { exists: true, data: () => ({ items: [{ item_id: 'ITEM1', order_qty: 10 }] }) }
            : { exists: false, data: () => ({}) }
        ),
      })),
    });
  });

  it('어댑터 결과 DELIVERED -> isDelivered: true 및 자동 입고 진입', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      fetchCalls.push(url);
      return {
        ok: true,
        json: async () => ({
          complete: true,
          level: 6,
          trackingDetails: [
            { timeString: '2026-10-10 10:00', where: '배달지점', kind: '배달완료' },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const req = new NextRequest(
      'http://localhost:3000/api/external-apis/tracking?invoice=12345678&courier=CJ&po_id=PO1&item_id=ITEM1&qty=2'
    );
    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.data.isDelivered).toBe(true);
    expect(body.data.itemLevel).toBe(4);
    expect(body.data.statusText).toContain('배달완료');

    expect(mocks.executeAutoGoodsReceipt).toHaveBeenCalledTimes(1);
    expect(mocks.executeAutoGoodsReceipt).toHaveBeenCalledWith(
      'COMP_A',
      expect.objectContaining({
        purchaseOrderId: 'PO1',
        itemId: 'ITEM1',
        orderQuantity: 2,
        deliveryLevel: 4,
      })
    );
  });

  it('어댑터 결과 IN_TRANSIT -> isDelivered: false, 자동 입고 미호출', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      fetchCalls.push(url);
      return {
        ok: true,
        json: async () => ({
          complete: false,
          level: 3,
          trackingDetails: [
            { timeString: '2026-10-10 08:00', where: '옥천HUB', kind: '간선상차' },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const req = new NextRequest(
      'http://localhost:3000/api/external-apis/tracking?invoice=12345678&courier=CJ&po_id=PO1&item_id=ITEM1&qty=2'
    );
    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.data.isDelivered).toBe(false);
    expect(body.data.itemLevel).toBe(2);
    expect(mocks.executeAutoGoodsReceipt).not.toHaveBeenCalled();
  });

  it('응답 키 집합이 기존 ParcelTrackingData 스펙과 완전히 일치', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      fetchCalls.push(url);
      return {
        ok: true,
        json: async () => ({
          complete: false,
          level: 2,
          trackingDetails: [],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const req = new NextRequest(
      'http://localhost:3000/api/external-apis/tracking?invoice=12345678&courier=CJ'
    );
    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    const keys = Object.keys(body.data).sort();
    const expectedKeys = [
      'courierName',
      'invoiceNo',
      'receiverName',
      'itemLevel',
      'statusText',
      'isDelivered',
      'steps',
    ].sort();
    expect(keys).toEqual(expectedKeys);
  });

  it('provider가 sweettracker일 때 taekbae URL 호출 0회', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      fetchCalls.push(url);
      return {
        ok: true,
        json: async () => ({
          complete: false,
          level: 3,
          trackingDetails: [],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const req = new NextRequest(
      'http://localhost:3000/api/external-apis/tracking?invoice=12345678&courier=CJ'
    );
    await GET(req);

    expect(fetchCalls.length).toBeGreaterThan(0);
    const hasTaekbae = fetchCalls.some((url) => url.includes('taekbae.net'));
    expect(hasTaekbae).toBe(false);

    const allSweettracker = fetchCalls.every((url) =>
      url.startsWith('https://info.sweettracker.co.kr')
    );
    expect(allSweettracker).toBe(true);
  });
});
