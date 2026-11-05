import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { computeShipmentRequestHash } from '@/lib/logistics/shipmentIdempotency';
import { computeShipmentLotRequestHash } from '@/lib/inventory/lots/lotDto';

const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), verifyUser = vi.fn(), checkWritePermission = vi.fn(), checkModuleEntitlement = vi.fn();
  return { transaction, runTransaction, doc, collection, verifyUser, checkWritePermission, checkModuleEntitlement, db: { collection, runTransaction } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP'), increment: vi.fn((n) => ({ increment: n })) },
}));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: vi.fn(async () => 'SH-202610-00001') }));

import { POST } from './route';

describe('POST /api/logistics/shipments — LOT 경로 검증', () => {
  const salesOrderRef = { id: 'SO-1', collection: vi.fn(() => ({ id: 'Items-ref' })) };
  const shipmentRef = { id: 'SH-NEW' }, txRef = { id: 'TX-1' };
  const whDocRef = {
    id: 'ITEM-1',
    path: 'Companies/COMP-A/Lists/WH-CENTRAL/Items/ITEM-1',
    parent: { parent: { id: 'WH-CENTRAL' } },
    collection: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })),
  };
  const lotDocRef = { id: 'L1', path: 'Companies/COMP-A/InventoryLots/L1' };
  const statsDocRef = { id: '2026-10', path: 'Companies/COMP-A/LotMonthStats/2026-10' };

  const postReq = (b: any) => POST(new NextRequest('http://localhost:3000/api/logistics/shipments', { method: 'POST', body: JSON.stringify(b) }));

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-ship-1',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'admin', rank: '사원', user_name: '물류담당' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((sub: string) => {
          if (sub === 'SalesOrders') return { doc: vi.fn(() => salesOrderRef) };
          if (sub === 'Shipments') return { doc: vi.fn(() => shipmentRef) };
          if (sub === 'Inventory_Transactions') return { doc: vi.fn(() => txRef) };
          if (sub === 'Inventory_Lists') {
            return { doc: vi.fn((id?: string) => ({ get: vi.fn(async () => ({ exists: id === 'WH-CENTRAL', data: () => ({ is_deleted: false, list_name: '중앙창고' }) })) })) };
          }
          if (sub === 'Lists') {
            return { doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => whDocRef), where: vi.fn(() => ({ limit: vi.fn(() => ({})) })) })) })) };
          }
          if (sub === 'InventoryLots') {
            const lotQuery: any = {
              path: 'Companies/COMP-A/InventoryLots',
              where: vi.fn(() => lotQuery),
              limit: vi.fn(() => lotQuery),
              get: vi.fn(async () => ({ docs: [], empty: true })),
            };
            return {
              doc: vi.fn(() => lotDocRef),
              where: vi.fn(() => lotQuery),
            };
          }
          if (sub === 'LotMonthStats') return { doc: vi.fn(() => statsDocRef) };
          if (sub === 'config') return { doc: vi.fn(() => ({ get: vi.fn(async () => ({ exists: true, data: () => ({ lot_policy: 'WARN' }) })) })) };
          return { doc: vi.fn() };
        }),
      })),
    }));
  });

  it('LOT 없는 요청 해시가 기존 computeShipmentRequestHash 와 동일하다', () => {
    const input = {
      salesOrderId: 'SO-1',
      warehouseId: 'WH-CENTRAL',
      lines: [{ item_key: 'ITEM-1', qty: 5 }],
      items: [{ item_id: 'ITEM-1', qty: 5 }],
    };
    const legacyHash = computeShipmentRequestHash(input);
    const lotHash = computeShipmentLotRequestHash(input);
    expect(lotHash).toBe(legacyHash);
  });

  it('비LOT 품목에 lots 가 전달되면 400 LOT_NOT_TRACKED 를 반환한다', async () => {
    const soData = {
      order_number: 'SO-101',
      status: 'WAITING_SHIPMENT',
      branch_id: 'HQ',
      items: [{ item_id: 'ITEM-1', item_name: '비LOT품목', quantity: 10, shipped_qty: 0, price: 1000 }],
    };
    const whItemData = { item_name: '비LOT품목', quantity: 20, lot_tracked: false, is_food: false, lot_assigned_qty: 0 };

    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (ref === salesOrderRef) return { exists: true, data: () => soData };
      if (ref.id === 'Items-ref') return { empty: true, docs: [] };
      if (ref === whDocRef) return { exists: true, id: 'ITEM-1', ref: whDocRef, data: () => whItemData };
      return { exists: false, empty: true, docs: [] };
    });

    const res = await postReq({
      salesOrderId: 'SO-1',
      warehouseId: 'WH-CENTRAL',
      lines: [{ item_key: 'ITEM-1', qty: 2, lots: [{ lot_id: 'L1', qty: 2 }] }],
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('LOT_NOT_TRACKED');
    expect(body.code).toBe('LOT_NOT_TRACKED');
  });

  it('lots 있는 직접 출하 성공 시 200 및 lot_summary 를 반환한다', async () => {
    const soData = {
      order_number: 'SO-101',
      status: 'WAITING_SHIPMENT',
      branch_id: 'HQ',
      items: [{ item_id: 'ITEM-1', item_name: 'LOT품목', quantity: 10, shipped_qty: 0, price: 1000 }],
    };
    const whItemData = { item_name: 'LOT품목', quantity: 20, lot_tracked: true, is_food: false, lot_assigned_qty: 10 };
    const lotData = {
      id: 'L1',
      lot_number: 'LOT-001',
      lot_scheme: 'V2',
      lot_remaining_qty: 10,
      hold_qty: 0,
      is_open: true,
      expiration_date: '2026-12-31',
      warehouse_id: 'WH-CENTRAL',
      inventory_item_id: 'ITEM-1',
    };

    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (ref === salesOrderRef) return { exists: true, data: () => soData };
      if (ref.id === 'Items-ref') return { empty: true, docs: [] };
      if (ref === whDocRef) return { exists: true, id: 'ITEM-1', ref: whDocRef, data: () => whItemData };
      if (ref === lotDocRef) return { exists: true, id: 'L1', ref: lotDocRef, data: () => lotData };
      if (ref?.path?.includes('InventoryLots')) {
        return { docs: [{ id: 'L1', ref: lotDocRef, data: () => lotData }], empty: false };
      }
      return { exists: false, empty: true, docs: [] };
    });

    const res = await postReq({
      salesOrderId: 'SO-1',
      warehouseId: 'WH-CENTRAL',
      lines: [{ item_key: 'ITEM-1', qty: 5, lots: [{ lot_id: 'L1', qty: 3 }] }],
      lot_ack_unassigned: true,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.lot_summary).toEqual([{ item_id: 'ITEM-1', assigned: 3, unassigned: 2 }]);
  });

  it('LotGuardError 발생 시 응답에 detail(item_id)을 보존한다', async () => {
    const soData = {
      order_number: 'SO-101',
      status: 'WAITING_SHIPMENT',
      branch_id: 'HQ',
      items: [{ item_id: 'ITEM-1', item_name: '식품품목', quantity: 10, shipped_qty: 0, price: 1000 }],
    };
    // 식품 품목인데 미지정 출하 시도 -> 409 LOT_FOOD_UNASSIGNED_BLOCKED
    const whItemData = { item_name: '식품품목', quantity: 20, lot_tracked: true, is_food: true, lot_assigned_qty: 10 };
    const lotData = {
      id: 'L1', lot_number: 'LOT-001', lot_scheme: 'V2', lot_remaining_qty: 10,
      hold_qty: 0, is_open: true, expiration_date: '2026-12-31', warehouse_id: 'WH-CENTRAL', inventory_item_id: 'ITEM-1',
    };

    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (ref === salesOrderRef) return { exists: true, data: () => soData };
      if (ref.id === 'Items-ref') return { empty: true, docs: [] };
      if (ref === whDocRef) return { exists: true, id: 'ITEM-1', ref: whDocRef, data: () => whItemData };
      if (ref === lotDocRef) return { exists: true, id: 'L1', ref: lotDocRef, data: () => lotData };
      if (ref?.path?.includes('InventoryLots')) {
        return { docs: [{ id: 'L1', ref: lotDocRef, data: () => lotData }], empty: false };
      }
      return { exists: false, empty: true, docs: [] };
    });

    const res = await postReq({
      salesOrderId: 'SO-1',
      warehouseId: 'WH-CENTRAL',
      lines: [{ item_key: 'ITEM-1', qty: 5, lots: [{ lot_id: 'L1', qty: 3 }] }], // 2개 미지정
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('LOT_FOOD_UNASSIGNED_BLOCKED');
    expect(body.detail).toBeDefined();
    expect(body.detail.item_id).toBe('ITEM-1');
  });
});
