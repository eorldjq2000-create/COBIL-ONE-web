import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeShipment } from './executeShipment';
import { ShipmentSerialError } from '@/services/inventory/serials/shipmentSerials';

describe('executeShipment - Serials Bypass Guard Integration Tests', () => {
  let store: Map<string, any>;
  let writes: Array<{ type: string; path: string; data: any }>;
  let mockDb: any;

  beforeEach(() => {
    store = new Map();
    writes = [];

    const makeDocRef = (path: string): any => ({
      id: path.split('/').pop(),
      path,
      collection: (col: string) => makeColRef(`${path}/${col}`),
    });

    const makeColRef = (path: string): any => ({
      path,
      doc: (id: string) => makeDocRef(`${path}/${id}`),
      where: (field: string, op: string, val: any) => ({
        limit: (_n: number) => ({
          _isQuery: true,
          get: async () => {
            const prefix = `${path}/`;
            const docs = Array.from(store.entries())
              .filter(([k, d]) => k.startsWith(prefix) && d[field] === val)
              .map(([k, d]) => ({ id: k.replace(prefix, ''), ref: makeDocRef(k), data: () => d }));
            return { empty: docs.length === 0, docs };
          },
        }),
      }),
      limit: (_n: number) => ({
        _isQuery: true,
        get: async () => {
          const prefix = `${path}/`;
          const docs = Array.from(store.entries())
            .filter(([k]) => k.startsWith(prefix))
            .map(([k, d]) => ({ id: k.replace(prefix, ''), ref: makeDocRef(k), data: () => d }));
          return { empty: docs.length === 0, docs };
        },
      }),
    });

    const mockTx = {
      get: vi.fn(async (ref: any) => {
        if (ref?._isQuery) return ref.get();
        if (ref?.docs !== undefined) return ref;
        const data = store.get(ref.path);
        return { exists: Boolean(data), id: ref.id, ref, data: () => data };
      }),
      set: vi.fn((ref: any, data: any) => {
        writes.push({ type: 'set', path: ref.path, data });
        store.set(ref.path, data);
      }),
      update: vi.fn((ref: any, data: any) => {
        writes.push({ type: 'update', path: ref.path, data });
        const cur = store.get(ref.path) || {};
        store.set(ref.path, { ...cur, ...data });
      }),
      delete: vi.fn((ref: any) => {
        writes.push({ type: 'delete', path: ref.path, data: null });
        store.delete(ref.path);
      }),
    };

    mockDb = {
      collection: (col: string) => makeColRef(col),
      runTransaction: async (cb: (tx: any) => Promise<any>) => cb(mockTx),
    };
  });

  const setupCommon = (serialTracking = true, initialQty = 10, skuCode?: string) => {
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_SERIAL', {
      item_name: '시리얼품목',
      quantity: initialQty,
      serial_tracking: serialTracking,
      ...(skuCode ? { sku_code: skuCode } : {}),
    });
    store.set('Companies/COMP_A/SalesOrders/SO_1', {
      order_number: 'SO-001',
      status: 'APPROVED',
      client_name: '고객사',
      items: [
        {
          item_id: skuCode || 'ITEM_SERIAL',
          item_name: '시리얼품목',
          qty: 2,
          price: 1000,
          shipped_qty: 0,
        },
      ],
    });
  };

  const getInventoryWrites = () => writes.filter((w) => w.path.includes('/Lists/WH_1/Items/'));

  const baseOptions = () => ({
    company_code: 'COMP_A',
    salesOrderId: 'SO_1',
    warehouseId: 'WH_1',
    shipmentNo: 'SH-001',
    uid: 'u1',
    userRole: 'admin',
    userBranch: 'HQ',
    callerRank: '대표',
    userName: '관리자',
    salesOrderRef: { path: 'Companies/COMP_A/SalesOrders/SO_1', id: 'SO_1', collection: () => ({ empty: true, docs: [] }) },
    shipmentRef: { path: 'Companies/COMP_A/Shipments/SHP_1', id: 'SHP_1' },
  });

  it('1. item_id 가 SKU 일 때 시리얼 없이 출하 시도 시 409 및 재고 쓰기 0건', async () => {
    setupCommon(true, 10, 'SKU_AIR_001');
    const opts = { ...baseOptions(), lines: [{ item_key: 'SKU_AIR_001', qty: 1 }] };
    await expect(executeShipment(mockDb, opts as any)).rejects.toThrow();
    expect(getInventoryWrites()).toHaveLength(0);
  });

  it('2. lines 없는 전량 출하 시도 시 시리얼 품목이면 409 및 재고 쓰기 0건', async () => {
    setupCommon(true, 10);
    const opts = { ...baseOptions(), lines: undefined };
    await expect(executeShipment(mockDb, opts as any)).rejects.toThrow();
    expect(getInventoryWrites()).toHaveLength(0);
  });

  it('3. item_id 위조 시도 시에도 409 및 재고 쓰기 0건', async () => {
    setupCommon(true, 10);
    const opts = { ...baseOptions(), lines: [{ item_key: '0', item_id: 'FAKE_ITEM_ID', qty: 1 }] };
    await expect(executeShipment(mockDb, opts as any)).rejects.toThrow();
    expect(getInventoryWrites()).toHaveLength(0);
  });

  it('4. item_key:"0" 으로 시리얼 누락 시 409 및 재고 쓰기 0건', async () => {
    setupCommon(true, 10);
    const opts = { ...baseOptions(), lines: [{ item_key: '0', qty: 1 }] };
    await expect(executeShipment(mockDb, opts as any)).rejects.toThrow();
    expect(getInventoryWrites()).toHaveLength(0);
  });

  it('5. quantity:1 + 시리얼 1개인데 실제 2개 차감 시 409 및 재고 쓰기 0건', async () => {
    setupCommon(true, 10);
    store.set('Companies/COMP_A/SerialLedger/ITEM_SERIAL__SN-01', {
      status: 'IN',
      item_id: 'ITEM_SERIAL',
      serial: 'SN-01',
      warehouse_id: 'WH_1',
    });
    const opts = {
      ...baseOptions(),
      lines: [{ item_key: '0', qty: 2, serials: ['SN-01'] }],
    };
    await expect(executeShipment(mockDb, opts as any)).rejects.toThrow();
    expect(getInventoryWrites()).toHaveLength(0);
  });

  it('6. 비시리얼 품목 정상 출고는 통과 및 재고 정상 차감', async () => {
    setupCommon(false, 10);
    const opts = { ...baseOptions(), lines: [{ item_key: '0', qty: 1 }] };
    const res = await executeShipment(mockDb, opts as any);
    expect(res).toBeDefined();
    expect(getInventoryWrites().length).toBeGreaterThan(0);
    const updated = store.get('Companies/COMP_A/Lists/WH_1/Items/ITEM_SERIAL');
    expect(updated.quantity).toBe(9);
  });
});
