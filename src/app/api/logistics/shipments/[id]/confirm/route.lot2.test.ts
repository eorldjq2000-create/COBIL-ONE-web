import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';

let hasWritten = false;
let writesCount = 0;
const writtenSets: Array<{ path: string; data: any }> = [];

const mocks = vi.hoisted(() => {
  const transaction = {
    get: vi.fn(),
    set: vi.fn((ref: { path: string }, data: any) => { hasWritten = true; writesCount++; writtenSets.push({ path: ref.path, data }); }),
    update: vi.fn(() => { hasWritten = true; writesCount++; }),
    delete: vi.fn(() => { hasWritten = true; writesCount++; }),
  };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), verifyUser = vi.fn(), checkWritePermission = vi.fn(), checkModuleEntitlement = vi.fn();
  const executeShipment = vi.fn();
  return { transaction, runTransaction, doc, collection, verifyUser, checkWritePermission, checkModuleEntitlement, executeShipment, db: { collection, runTransaction } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TS'), increment: (n: number) => ({ increment: n }) } }));
vi.mock('@/lib/finance/monthLock', () => ({ assertMonthOpen: vi.fn(async () => true) }));
vi.mock('@/lib/finance/postingMode', () => ({ getPostingMode: vi.fn(async () => 'AUTO'), resolveEntryStatus: vi.fn(() => 'POSTED') }));

vi.mock('@/lib/logistics/executeShipment', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/logistics/executeShipment')>();
  mocks.executeShipment.mockImplementation(actual.executeShipment);
  return { ...actual, executeShipment: mocks.executeShipment };
});

import { POST } from './route';

describe('POST /api/logistics/shipments/[id]/confirm - lot2 tests', () => {
  const salesOrderRef = { id: 'SO-1', path: 'Companies/COMP-A/SalesOrders/SO-1', collection: vi.fn(() => ({ empty: true, docs: [] })) };
  const whDocRef1 = { id: 'ITEM-1', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', collection: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })) };
  let currentShipData: any = null, currentSoData: any = null, inTxShipData: any = null, currentWhItemData: any = null;

  const shaEmpty = crypto.createHash('sha256').update('{}').digest('hex');

  const postConfirm = (id: string, bodyText?: string) =>
    POST(new NextRequest(`http://localhost:3000/api/logistics/shipments/${id}/confirm`, {
      method: 'POST',
      body: bodyText !== undefined ? bodyText : undefined,
    }), { params: Promise.resolve({ id }) });

  const mockLotDocs = [{
    id: 'L2',
    data: () => ({
      id: 'L2',
      lot_id: 'L2',
      lot_remaining_qty: 10,
      lot_scheme: 'V2',
      is_open: true,
      warehouse_id: 'WH-1',
      inventory_item_id: 'ITEM-1',
      hold_qty: 0,
      quality_status: 'AVAILABLE',
    }),
  }];
  const lotQuery: any = { _isLotQuery: true, where: () => lotQuery, limit: () => lotQuery, get: async () => ({ docs: mockLotDocs }) };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    writesCount = 0;
    writtenSets.length = 0;
    inTxShipData = null;
    currentWhItemData = { quantity: 20, item_name: '품목1' };
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-wh-1',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'admin', rank: '사원', user_name: '물류원' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    currentShipData = {
      shipment_no: 'SH-2026-0001', status: 'READY', warehouse_id: 'WH-1', sales_order_id: 'SO-1',
      lines: [{ item_key: 'ITEM-1', qty: 5 }], carrier_name: 'CJ', tracking_number: '1234',
    };
    currentSoData = {
      order_number: 'SO-2026-001', status: 'CONFIRMED', branch_id: 'HQ',
      items: [{ item_id: 'ITEM-1', item_name: '품목1', quantity: 10, shipped_qty: 0, price: 1000 }],
    };

    mocks.collection.mockImplementation(() => ({
      doc: vi.fn((companyId?: string) => ({
        collection: vi.fn((sub: string) => {
          if (sub === 'Shipments') return { doc: (subId?: string) => ({ id: subId, path: `Companies/${companyId}/Shipments/${subId}`, get: async () => ({ exists: subId === 'SH-READY-1' && !!currentShipData, data: () => currentShipData }) }) };
          if (sub === 'SalesOrders') return { doc: () => salesOrderRef };
          if (sub === 'Inventory_Lists') return { doc: (subId?: string) => ({ get: async () => ({ exists: subId === 'WH-1', data: () => ({ is_deleted: false }) }) }) };
          if (sub === 'Lists') return { doc: () => ({ collection: () => ({ doc: () => whDocRef1, where: () => ({ limit: () => ({}) }) }) }) };
          if (sub === 'Inventory_Transactions') return { doc: () => ({ path: `Companies/${companyId}/Inventory_Transactions/mock-tx` }) };
          if (sub === 'InventoryLots') return { doc: (subId?: string) => ({ id: subId || 'L2', path: `Companies/${companyId}/InventoryLots/${subId || 'L2'}` }), where: () => lotQuery };
          return { doc: (subId?: string) => ({ id: subId || 'mock-id', path: `mock/${subId}` }), where: () => lotQuery };
        }),
      })),
    }));

    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (ref?.id === 'SH-READY-1') {
        const d = inTxShipData || currentShipData;
        return { exists: !!d, data: () => d };
      }
      if (ref === salesOrderRef) return { exists: !!currentSoData, data: () => currentSoData };
      if (ref === whDocRef1) return { exists: true, id: 'ITEM-1', ref: whDocRef1, data: () => currentWhItemData };
      if (ref?._isLotQuery || ref?.path?.includes('InventoryLots')) {
        return { docs: mockLotDocs, exists: true, data: () => mockLotDocs[0].data() };
      }
      return { exists: false, empty: true, docs: [] };
    });
  });

  it('role이 null 또는 빈 문자열인 경우 userRole 기본값 user로 executeShipment에 전달', async () => {
    for (const nullishRole of [null, '']) {
      mocks.verifyUser.mockResolvedValueOnce({
        status: 200, uid: 'user-wh-1',
        userData: { company_code: 'COMP-A', branch: 'HQ', role: nullishRole, rank: '사원', user_name: '물류원' },
      });
      const res = await postConfirm('SH-READY-1', '');
      expect(res.status).toBe(200);
      expect(mocks.executeShipment).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ userRole: 'user' })
      );
    }
  });

  it('lots_override 정상 경로: 저장 lines 줄에 {lot_id: L2, qty: 5} 지정 시 200 및 lot_summary assigned 5', async () => {
    currentWhItemData = { id: 'ITEM-1', quantity: 20, item_name: '품목1', lot_tracked: true, lot_assigned_qty: 10 };
    const validBody = JSON.stringify({
      lots_override: [{ item_key: 'ITEM-1', lots: [{ lot_id: 'L2', qty: 5 }] }],
    });
    const res = await postConfirm('SH-READY-1', validBody);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.lot_summary).toEqual([{ item_id: 'ITEM-1', assigned: 5, unassigned: 0 }]);
    const outTx = writtenSets.find((w) => w.path.includes('Inventory_Transactions') && w.data.type === 'OUT');
    expect(outTx).toBeDefined();
    expect(outTx?.data.quantity).toBe(5);
  });

  it('없는 item_key ZZ 및 앞뒤 공백 item_key -> 400 LOT_OVERRIDE_UNKNOWN_LINE 및 쓰기 0', async () => {
    for (const invalidKey of ['ZZ', ' ITEM-1 ']) {
      hasWritten = false;
      const res = await postConfirm('SH-READY-1', JSON.stringify({
        lots_override: [{ item_key: invalidKey, lots: [{ lot_id: 'L2', qty: 5 }] }],
      }));
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.code).toBe('LOT_OVERRIDE_UNKNOWN_LINE');
      expect(hasWritten).toBe(false);
    }
  });

  it('같은 item_key 두 번 -> 400 LOT_OVERRIDE_DUP_LINE 및 쓰기 0', async () => {
    const res = await postConfirm('SH-READY-1', JSON.stringify({
      lots_override: [
        { item_key: 'ITEM-1', lots: [{ lot_id: 'L1', qty: 2 }] },
        { item_key: 'ITEM-1', lots: [{ lot_id: 'L2', qty: 3 }] },
      ],
    }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('LOT_OVERRIDE_DUP_LINE');
    expect(hasWritten).toBe(false);
  });

  it('트랜잭션 안 비교: 첫 읽기 READY, 트랜잭션 안에서 SHIPPED + 다른 해시 409 쓰기 0, 같은 해시 200 idempotent', async () => {
    currentShipData.status = 'READY';
    inTxShipData = {
      shipment_no: 'SH-2026-0001',
      status: 'SHIPPED',
      request_hash: 'confirm:SH-READY-1:different_hash',
    };
    const diffRes = await postConfirm('SH-READY-1', '');
    expect(diffRes.status).toBe(409);
    const diffBody = await diffRes.json();
    expect(diffBody.code).toBe('IDEMPOTENCY_BODY_MISMATCH');
    expect(writesCount).toBe(0);

    inTxShipData.request_hash = `confirm:SH-READY-1:${shaEmpty}`;
    const sameRes = await postConfirm('SH-READY-1', '');
    expect(sameRes.status).toBe(200);
    const sameBody = await sameRes.json();
    expect(sameBody.idempotent).toBe(true);
    expect(writesCount).toBe(0);
  });
});
