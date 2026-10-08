import { describe, it, expect, beforeEach } from 'vitest';
import { buildPickingPreview, sortPickingRows } from './pickingPreview';

describe('pickingPreview', () => {
  const cc = 'COMP_TEST';
  const whId = 'wh_01';
  const orderId = 'order_01';
  let store: Map<string, any>;
  let writes: number;
  let locationReads: number;
  let db: any;

  beforeEach(() => {
    store = new Map();
    writes = 0;
    locationReads = 0;

    const docRef = (p: string): any => ({
      path: p,
      id: p.split('/').pop()!,
      get: async () => {
        if (p.includes('/Locations/')) locationReads++;
        const exists = store.has(p);
        const data = store.get(p);
        return { exists, data: () => data };
      },
      set: () => { writes++; },
      update: () => { writes++; },
      delete: () => { writes++; },
      collection: (sub: string) => colRef(`${p}/${sub}`),
    });

    const colRef = (cp: string): any => ({
      path: cp,
      doc: (id?: string) => docRef(`${cp}/${id || 'auto-id'}`),
      where: (f: string, _op: string, v: any) => ({
        limit: (n: number) => ({
          get: async () => {
            const matches = [...store.entries()]
              .filter(([p, val]) => p.startsWith(`${cp}/`) && val?.[f] === v)
              .slice(0, n)
              .map(([p, val]) => ({ id: p.split('/').pop()!, data: () => val }));
            return { docs: matches, empty: matches.length === 0 };
          },
        }),
      }),
    });

    db = { collection: colRef };
    store.set(`Companies/${cc}/Inventory_Lists/${whId}`, { is_deleted: false });
  });

  it('id 정확 일치 & 쓰기 0 단언', async () => {
    store.set(`Companies/${cc}/SalesOrders/${orderId}`, {
      items: [{ item_id: 'i1', item_name: '품목1', qty: 5, shipped_qty: 0 }],
    });
    store.set(`Companies/${cc}/Inventory_Lists/${whId}/Items/i1`, {
      quantity: 50, location: 'LOC-1',
    });

    const rows = await buildPickingPreview(db, cc, { salesOrderId: orderId, warehouseId: whId });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ item_key: 'i1', match: 'EXACT', location_code: 'LOC-1', available: 50 });
    expect(writes).toBe(0);
  });

  it('sku 1건 매칭 & sku 2건 AMBIGUOUS (위치 null)', async () => {
    store.set(`Companies/${cc}/SalesOrders/${orderId}`, {
      items: [
        { item_name: '단일SKU', sku: 'SKU-1', qty: 2 },
        { item_name: '중복SKU', sku: 'SKU-DUP', qty: 2 },
      ],
    });
    store.set(`Companies/${cc}/Inventory_Lists/${whId}/Items/wh_i1`, {
      sku_code: 'SKU-1', stock: 10, location: 'LOC-A',
    });
    store.set(`Companies/${cc}/Inventory_Lists/${whId}/Items/wh_i2`, { sku_code: 'SKU-DUP', location: 'LOC-D1' });
    store.set(`Companies/${cc}/Inventory_Lists/${whId}/Items/wh_i3`, { sku_code: 'SKU-DUP', location: 'LOC-D2' });

    const rows = await buildPickingPreview(db, cc, { salesOrderId: orderId, warehouseId: whId });
    const single = rows.find((r) => r.item_name === '단일SKU');
    const dup = rows.find((r) => r.item_name === '중복SKU');
    expect(single).toMatchObject({ match: 'EXACT', location_code: 'LOC-A' });
    expect(dup).toMatchObject({ match: 'AMBIGUOUS', location_code: null, available: 0 });
    expect(writes).toBe(0);
  });

  it('이름 0건 → NOT_FOUND', async () => {
    store.set(`Companies/${cc}/SalesOrders/${orderId}`, {
      items: [{ item_name: '없는품목', qty: 1 }],
    });
    const rows = await buildPickingPreview(db, cc, { salesOrderId: orderId, warehouseId: whId });
    expect(rows[0]).toMatchObject({ match: 'NOT_FOUND', location_code: null, available: 0 });
    expect(writes).toBe(0);
  });

  it('location_id 활성·같은 창고 → code / 다른 창고·비활성 위치 → location 문자열', async () => {
    store.set(`Companies/${cc}/SalesOrders/${orderId}`, {
      items: [
        { item_id: 'i-active', item_name: '활성', qty: 1 },
        { item_id: 'i-other', item_name: '타창고', qty: 1 },
        { item_id: 'i-inactive', item_name: '비활성', qty: 1 },
      ],
    });
    store.set(`Companies/${cc}/Locations/loc-ok`, { code: 'BIN-OK', is_active: true, warehouse_id: whId });
    store.set(`Companies/${cc}/Locations/loc-diff`, { code: 'BIN-DIFF', is_active: true, warehouse_id: 'other_wh' });
    store.set(`Companies/${cc}/Locations/loc-off`, { code: 'BIN-OFF', is_active: false, warehouse_id: whId });

    store.set(`Companies/${cc}/Inventory_Lists/${whId}/Items/i-active`, { location_id: 'loc-ok', location: 'FALLBACK' });
    store.set(`Companies/${cc}/Inventory_Lists/${whId}/Items/i-other`, { location_id: 'loc-diff', location: 'FB-OTHER' });
    store.set(`Companies/${cc}/Inventory_Lists/${whId}/Items/i-inactive`, { location_id: 'loc-off', location: 'FB-INACTIVE' });

    const rows = await buildPickingPreview(db, cc, { salesOrderId: orderId, warehouseId: whId });
    expect(rows.find((r) => r.item_key === 'i-active')?.location_code).toBe('BIN-OK');
    expect(rows.find((r) => r.item_key === 'i-other')?.location_code).toBe('FB-OTHER');
    expect(rows.find((r) => r.item_key === 'i-inactive')?.location_code).toBe('FB-INACTIVE');
    expect(writes).toBe(0);
  });

  it('남은 수량 0 행 제외', async () => {
    store.set(`Companies/${cc}/SalesOrders/${orderId}`, {
      items: [
        { item_id: 'i-shipped', item_name: '완료품', qty: 10, shipped_qty: 10 },
        { item_id: 'i-remain', item_name: '잔여품', qty: 10, shipped_qty: 6 },
      ],
    });
    store.set(`Companies/${cc}/Inventory_Lists/${whId}/Items/i-remain`, { location: 'B-01' });

    const rows = await buildPickingPreview(db, cc, { salesOrderId: orderId, warehouseId: whId });
    expect(rows).toHaveLength(1);
    expect(rows[0].item_key).toBe('i-remain');
    expect(rows[0].remaining).toBe(4);
    expect(writes).toBe(0);
  });

  it('같은 location_id 두 행 → Locations 읽기 1회 캐시', async () => {
    store.set(`Companies/${cc}/SalesOrders/${orderId}`, {
      items: [
        { item_id: 'item-a', item_name: 'A', qty: 1 },
        { item_id: 'item-b', item_name: 'B', qty: 1 },
      ],
    });
    store.set(`Companies/${cc}/Locations/shared-loc`, { code: 'SHARED-BIN', is_active: true, warehouse_id: whId });
    store.set(`Companies/${cc}/Inventory_Lists/${whId}/Items/item-a`, { location_id: 'shared-loc' });
    store.set(`Companies/${cc}/Inventory_Lists/${whId}/Items/item-b`, { location_id: 'shared-loc' });

    await buildPickingPreview(db, cc, { salesOrderId: orderId, warehouseId: whId });
    expect(locationReads).toBe(1);
    expect(writes).toBe(0);
  });

  it('sortPickingRows: location_code 있는 행 먼저 오름차순, 없는 행은 뒤 이름순', () => {
    const raw = [
      { item_name: '사과', location_code: null },
      { item_name: '바나나', location_code: 'Z-01' },
      { item_name: '포도', location_code: 'A-01' },
      { item_name: '당근', location_code: null },
    ];
    const sorted = sortPickingRows(raw);
    expect(sorted.map((r) => r.item_name)).toEqual(['포도', '바나나', '당근', '사과']);
  });
});
