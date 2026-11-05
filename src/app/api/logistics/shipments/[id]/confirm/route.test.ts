import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let hasWritten = false;
let writesCount = 0;

const mocks = vi.hoisted(() => {
  const transaction = {
    get: vi.fn(),
    set: vi.fn(() => { hasWritten = true; writesCount++; }),
    update: vi.fn(() => { hasWritten = true; writesCount++; }),
    delete: vi.fn(() => { hasWritten = true; writesCount++; }),
  };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), verifyUser = vi.fn(), checkWritePermission = vi.fn(), checkModuleEntitlement = vi.fn();
  return { transaction, runTransaction, doc, collection, verifyUser, checkWritePermission, checkModuleEntitlement, db: { collection, runTransaction } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TS') } }));
vi.mock('@/lib/finance/monthLock', () => ({ assertMonthOpen: vi.fn(async () => true) }));
vi.mock('@/lib/finance/postingMode', () => ({ getPostingMode: vi.fn(async () => 'AUTO'), resolveEntryStatus: vi.fn(() => 'POSTED') }));

import { POST } from './route';

describe('POST /api/logistics/shipments/[id]/confirm', () => {
  const salesOrderRef = { id: 'SO-1', collection: vi.fn(() => ({ empty: true, docs: [] })) };
  const whDocRef1 = { id: 'ITEM-1', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', collection: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })) };
  const whDocRef2 = { id: 'ITEM-2', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-2', collection: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })) };

  let currentShipData: any = null, currentSoData: any = null, whItem1Qty = 20, whItem2Qty = 20;

  const getShipmentMock = (companyId: string, subId: string) => ({
    id: subId, path: `Companies/${companyId}/Shipments/${subId}`,
    get: vi.fn(async () => {
      const match = companyId === 'COMP-A' && subId === 'SH-READY-1' && currentShipData;
      return { exists: !!match, data: () => (match ? currentShipData : null) };
    }),
  });

  const postConfirm = (id: string) =>
    POST(new NextRequest(`http://localhost:3000/api/logistics/shipments/${id}/confirm`, { method: 'POST' }), {
      params: Promise.resolve({ id }),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    writesCount = 0;
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-wh-1',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'admin', rank: '사원', user_name: '물류원' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    currentShipData = {
      shipment_no: 'SH-2026-0001', status: 'READY', warehouse_id: 'WH-1', sales_order_id: 'SO-1',
      lines: [{ item_key: 'ITEM-1', qty: 5 }], carrier_name: 'CJ대한통운', tracking_number: '12345678',
    };
    currentSoData = {
      order_number: 'SO-2026-001', status: 'CONFIRMED', branch_id: 'HQ',
      items: [{ item_id: 'ITEM-1', item_name: '품목1', quantity: 10, shipped_qty: 0, price: 1000 }],
    };
    whItem1Qty = 20;
    whItem2Qty = 20;

    mocks.collection.mockImplementation(() => ({
      doc: vi.fn((companyId?: string) => ({
        collection: vi.fn((sub: string) => ({
          doc: vi.fn((subId?: string) => {
            if (sub === 'Shipments') return getShipmentMock(companyId || 'COMP-A', subId || 'mock-ship');
            if (sub === 'SalesOrders') return salesOrderRef;
            if (sub === 'Inventory_Lists') return { get: vi.fn(async () => ({ exists: subId === 'WH-1', data: () => ({ is_deleted: false }) })) };
            if (sub === 'Lists') {
              return {
                collection: vi.fn(() => ({
                  doc: vi.fn((itemId?: string) => (itemId === 'ITEM-2' ? whDocRef2 : whDocRef1)),
                  where: vi.fn(() => ({ limit: vi.fn(() => ({})) })),
                })),
              };
            }
            return { id: subId || 'mock-id', path: `mock/${subId}` };
          }),
        })),
      })),
    }));

    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      if (ref?.id === 'SH-READY-1') return { exists: !!currentShipData, data: () => currentShipData };
      if (ref === salesOrderRef) return { exists: !!currentSoData, data: () => currentSoData };
      if (ref === whDocRef1) return { exists: true, id: 'ITEM-1', ref: whDocRef1, data: () => ({ quantity: whItem1Qty, item_name: '품목1' }) };
      if (ref === whDocRef2) return { exists: true, id: 'ITEM-2', ref: whDocRef2, data: () => ({ quantity: whItem2Qty, item_name: '품목2' }) };
      return { exists: false, empty: true, docs: [] };
    });
  });

  it('없는 id 404', async () => {
    currentShipData = null;
    const res = await postConfirm('SH-NON-EXISTENT');
    expect(res.status).toBe(404);
    expect(hasWritten).toBe(false);
  });

  it('다른 회사 경로 미접근 (404)', async () => {
    mocks.verifyUser.mockResolvedValueOnce({
      status: 200, uid: 'user-wh-1', userData: { company_code: 'COMP-B', branch: 'HQ', role: 'admin' },
    });
    const res = await postConfirm('SH-READY-1');
    expect(res.status).toBe(404);
    expect(hasWritten).toBe(false);
  });

  it('권한 없음 403·쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValueOnce({
      status: 200, uid: 'user-noperm', userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user' },
    });
    mocks.checkWritePermission.mockResolvedValueOnce(false);
    const res = await postConfirm('SH-READY-1');
    expect(res.status).toBe(403);
    expect(hasWritten).toBe(false);
    expect(writesCount).toBe(0);
  });

  it('CANCELED 409·쓰기 0', async () => {
    currentShipData.status = 'CANCELED';
    const res = await postConfirm('SH-READY-1');
    expect(res.status).toBe(409);
    expect(hasWritten).toBe(false);
  });

  it('이미 SHIPPED → idempotent·쓰기 0', async () => {
    currentShipData.status = 'SHIPPED';
    const res = await postConfirm('SH-READY-1');
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.idempotent).toBe(true);
    expect(hasWritten).toBe(false);
  });

  it('lines 없는 옛 READY 409', async () => {
    delete currentShipData.lines;
    const res = await postConfirm('SH-READY-1');
    const json = await res.json();
    expect(res.status).toBe(409);
    expect(json.code).toBe('LEGACY_READY_NO_LINES');
    expect(hasWritten).toBe(false);
  });

  it('정상 → 재고 차감·분개·수주 갱신 1회씩, 같은 문서 ID 유지, shipment_no 유지, status_history 추가', async () => {
    const res = await postConfirm('SH-READY-1');
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.shipmentId).toBe('SH-READY-1');
    expect(json.shipmentNo).toBe('SH-2026-0001');
    expect(hasWritten).toBe(true);

    const setCalls = mocks.transaction.set.mock.calls as any[];
    const shipSetCall = setCalls.find((c: any) => c[0]?.id === 'SH-READY-1');
    expect(shipSetCall).toBeTruthy();
    expect(shipSetCall?.[1]?.shipment_no).toBe('SH-2026-0001');
    expect(shipSetCall?.[1]?.status_history).toEqual(
      expect.arrayContaining([expect.objectContaining({ status: 'PARTIAL_SHIPPED' })])
    );
    expect(shipSetCall?.[2]).toEqual({ merge: true });
  });

  it('두 품목 중 둘째 재고 부족 → 전체 롤백(쓰기 0)', async () => {
    currentShipData.lines = [{ item_key: 'ITEM-1', qty: 5 }, { item_key: 'ITEM-2', qty: 5 }];
    currentSoData.items = [
      { item_id: 'ITEM-1', item_name: '품목1', quantity: 10, shipped_qty: 0, price: 1000 },
      { item_id: 'ITEM-2', item_name: '품목2', quantity: 10, shipped_qty: 0, price: 1000 },
    ];
    whItem1Qty = 20;
    whItem2Qty = 2;
    const res = await postConfirm('SH-READY-1');
    expect(res.status).toBe(409);
    expect(hasWritten).toBe(false);
    expect(writesCount).toBe(0);
  });

  it('수주 잔여 초과 400', async () => {
    currentShipData.lines = [{ item_key: 'ITEM-1', qty: 15 }];
    const res = await postConfirm('SH-READY-1');
    expect(res.status).toBe(400);
    expect(hasWritten).toBe(false);
  });
});
