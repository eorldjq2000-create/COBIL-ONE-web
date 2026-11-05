import { describe, it, expect, vi } from 'vitest';
import { executeShipment } from './executeShipment';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS', increment: (n: number) => ({ increment: n }) },
}));

function assertNoUndefined(obj: any, path = '') {
  if (obj === undefined) throw new Error(`Found undefined at ${path}`);
  if (obj === null || typeof obj !== 'object') return;
  for (const k of Object.keys(obj)) assertNoUndefined(obj[k], path ? `${path}.${k}` : k);
}

describe('executeShipment.lot — LOT 판매 출하 전체 흐름 검증 (엄격 목)', () => {
  const cc = 'COMP-1', whId = 'WH-1', soId = 'SO-1', shId = 'SH-1';

  function setupMock(cfg: { whItemData?: any; lotDocs?: any[]; policy?: 'WARN' | 'BLOCK'; orderItems?: any[]; nonLotWhData?: any }) {
    const whItem = cfg.whItemData ?? { id: 'ITEM-1', item_name: 'LOT품목', quantity: 20, lot_assigned_qty: 10, lot_tracked: true, is_food: false };
    const nonLotItem = cfg.nonLotWhData ?? { id: 'ITEM-2', item_name: '일반품목', quantity: 30, lot_tracked: false, is_food: false };
    const lots = cfg.lotDocs ?? [{ id: 'L1', lot_number: 'LOT-1', lot_scheme: 'V2', lot_remaining_qty: 10, hold_qty: 0, is_open: true, expiration_date: '2026-12-31', warehouse_id: whId, inventory_item_id: 'ITEM-1' }];
    const orderItems = cfg.orderItems ?? [{ docId: 'OI-1', item_id: 'ITEM-1', item_name: 'LOT품목', quantity: 10, shipped_qty: 0, price: 1000 }];

    const store = new Map<string, any>([
      [`Companies/${cc}/SalesOrders/${soId}`, { order_number: 'SO-100', status: 'WAITING_SHIPMENT', branch_id: 'HQ' }],
      [`Companies/${cc}/Lists/${whId}/Items/ITEM-1`, whItem],
      [`Companies/${cc}/Lists/${whId}/Items/ITEM-2`, nonLotItem],
      [`Companies/${cc}/config/warehouse`, { lot_policy: cfg.policy ?? 'WARN' }],
      ...lots.map(l => [`Companies/${cc}/InventoryLots/${l.id}`, l] as [string, any]),
    ]);

    const baseTx = {
      get: vi.fn(async (ref: any) => {
        const path = ref.path || ref.id || '';
        if (path.includes('config/warehouse')) return { exists: true, data: () => ({ lot_policy: cfg.policy ?? 'WARN' }) };
        if (path.endsWith('/SKU-1') || path.endsWith('/SKU-2')) {
          return { exists: true, id: 'ITEM-1', ref: makeDoc(`Companies/${cc}/Lists/${whId}/Items/ITEM-1`, 'ITEM-1'), data: () => whItem };
        }
        if (path === `Companies/${cc}/SalesOrders/${soId}/Items`) {
          return { empty: false, docs: orderItems.map((oi) => ({ id: oi.docId, ref: { path: `${path}/${oi.docId}` }, data: () => oi })) };
        }
        if (path.includes('Serials')) {
          return { exists: false, empty: true, size: 0, docs: [] };
        }
        if (ref?.where || path.includes('InventoryLots')) {
          const matched = lots.filter((l) => l.inventory_item_id === 'ITEM-1');
          return { docs: matched.map((l) => ({ id: l.id, ref: { path: `Companies/${cc}/InventoryLots/${l.id}` }, data: () => l })), empty: matched.length === 0 };
        }
        if (store.has(path)) return { exists: true, id: ref.id, ref, data: () => store.get(path) };
        return { exists: false, empty: true, docs: [] };
      }),
      set: vi.fn(), update: vi.fn(), delete: vi.fn(),
    };

    const strictTx = new StrictTransaction(baseTx);
    const makeQuery = (p: string): any => ({
      path: p,
      where: () => makeQuery(p),
      limit: () => makeQuery(p),
      get: () => baseTx.get({ path: p, where: true } as any),
    });
    const makeDoc = (p: string, id: string): any => ({
      id, path: p,
      collection: (sub: string) => makeCol(`${p}/${sub}`),
      get: () => baseTx.get({ path: p, id } as any),
    });
    const makeCol = (p: string): any => ({
      path: p,
      doc: (id = 'mock') => makeDoc(`${p}/${id}`, id),
      where: () => makeQuery(p),
      limit: () => makeQuery(p),
    });
    const mockDb = {
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(strictTx)),
      collection: (col: string) => makeCol(col),
    };

    const run = (opts: { lines?: any[]; lot?: any; role?: string }) => executeShipment(mockDb, {
      company_code: cc, salesOrderId: soId, warehouseId: whId, shipmentNo: 'SH-001', requestHash: 'hash-1',
      uid: 'user-1', userRole: opts.role ?? 'admin', userBranch: 'HQ', userName: '관리자',
      shipmentRef: { id: shId, path: `Companies/${cc}/Shipments/${shId}` },
      salesOrderRef: { id: soId, path: `Companies/${cc}/SalesOrders/${soId}`, collection: () => ({ path: `Companies/${cc}/SalesOrders/${soId}/Items` }) },
      lines: opts.lines, lot: opts.lot,
    });

    return { run, strictTx, store };
  }

  it('LOT 품목 2줄 같은 LOT 합산(D19) — 잔량 부족 시 LOT_SHORT', async () => {
    const { run } = setupMock({
      whItemData: { id: 'ITEM-1', item_name: 'LOT품목', quantity: 20, lot_assigned_qty: 5, lot_tracked: true, is_food: false },
      orderItems: [
        { docId: 'OI-1', item_id: 'SKU-1', quantity: 5, shipped_qty: 0, price: 1000 },
        { docId: 'OI-2', item_id: 'SKU-2', quantity: 5, shipped_qty: 0, price: 1000 },
      ],
      lotDocs: [{ id: 'L1', lot_number: 'LOT-1', lot_scheme: 'V2', lot_remaining_qty: 5, hold_qty: 0, is_open: true, warehouse_id: whId, inventory_item_id: 'ITEM-1' }],
    });

    // 2줄에서 L1을 각각 3개씩(총 6개) 요청 -> 잔량(5개) 초과로 LOT_SHORT 실패
    await expect(run({
      lines: [{ item_key: 'OI-1', qty: 3, lots: [{ lot_id: 'L1', qty: 3 }] }, { item_key: 'OI-2', qty: 3, lots: [{ lot_id: 'L1', qty: 3 }] }],
      lot: { lot_ack_unassigned: true },
    })).rejects.toThrow('LOT_SHORT');
  });

  it('비식품 WARN + ACK -> 미지정분 OUT_UNASSIGNED 1건 및 open_qty 정확', async () => {
    const { run, strictTx } = setupMock({
      lotDocs: [{ id: 'L1', lot_number: 'LOT-1', lot_scheme: 'V2', lot_remaining_qty: 10, hold_qty: 0, is_open: true, warehouse_id: whId, inventory_item_id: 'ITEM-1' }],
    });
    const res = await run({
      lines: [{ item_key: 'OI-1', qty: 5, lots: [{ lot_id: 'L1', qty: 3 }] }],
      lot: { lot_ack_unassigned: true },
    });
    expect(res.lot_summary).toEqual([{ item_id: 'ITEM-1', assigned: 3, unassigned: 2 }]);
    const writes = strictTx.getWrites();
    const unassignedMov = writes.find((w) => w.data?.type === 'OUT_UNASSIGNED');
    expect(unassignedMov).toBeDefined();
    expect(unassignedMov!.data.qty).toBe(2);
    expect(unassignedMov!.data.open_qty).toBe(2);
  });

  it('BLOCK 정책 -> 미지정분 존재 시 409 및 쓰기 0', async () => {
    const { run, strictTx } = setupMock({ policy: 'BLOCK' });
    await expect(run({
      lines: [{ item_key: 'OI-1', qty: 5, lots: [{ lot_id: 'L1', qty: 3 }] }],
      lot: { lot_ack_unassigned: true },
    })).rejects.toThrow('LOT_UNASSIGNED_BLOCKED');
    expect(strictTx.getWrites().length).toBe(0);
  });

  it('식품 미지정 -> 409 LOT_FOOD_UNASSIGNED_BLOCKED', async () => {
    const { run } = setupMock({
      whItemData: { id: 'ITEM-1', item_name: '식품', quantity: 20, lot_assigned_qty: 10, lot_tracked: true, is_food: true },
    });
    await expect(run({
      lines: [{ item_key: 'OI-1', qty: 5, lots: [{ lot_id: 'L1', qty: 3 }] }],
      lot: { lot_ack_unassigned: true },
    })).rejects.toThrow('LOT_FOOD_UNASSIGNED_BLOCKED');
  });

  it('소비기한 지난 LOT: 사유 + master -> 성공 및 lot_override, 직원 -> 403', async () => {
    const expLot = {
      id: 'L1', lot_number: 'LOT-EXP', lot_scheme: 'V2', lot_remaining_qty: 10, hold_qty: 0, is_open: true,
      expiration_date: '2020-01-01', warehouse_id: whId, inventory_item_id: 'ITEM-1',
    };
    // 1. 직원 -> 403
    const envStaff = setupMock({ lotDocs: [expLot] });
    await expect(envStaff.run({
      role: 'user',
      lines: [{ item_key: 'OI-1', qty: 2, lots: [{ lot_id: 'L1', qty: 2 }] }],
      lot: { lot_override_reason: '연구용' },
    })).rejects.toThrow();

    // 2. master -> 성공 및 lot_override 기록
    const envMaster = setupMock({ lotDocs: [expLot] });
    const res = await envMaster.run({
      role: 'master',
      lines: [{ item_key: 'OI-1', qty: 2, lots: [{ lot_id: 'L1', qty: 2 }] }],
      lot: { lot_override_reason: '연구용' },
    });
    expect(res.shipmentId).toBe(shId);
    const writes = envMaster.strictTx.getWrites();
    const shpWrite = writes.find((w) => w.ref?.path?.includes('Shipments'));
    expect(shpWrite?.data?.lot_override).toMatchObject({ reason: '연구용', by: 'user-1' });
  });

  it('LOT 품목 + 비LOT 품목 섞임: 비LOT 품목 데이터 불변 및 undefined 0', async () => {
    const { run, strictTx } = setupMock({
      orderItems: [
        { docId: 'OI-1', item_id: 'ITEM-1', quantity: 5, shipped_qty: 0, price: 1000 },
        { docId: 'OI-2', item_id: 'ITEM-2', quantity: 4, shipped_qty: 0, price: 2000 },
      ],
    });

    await run({
      lines: [{ item_key: 'OI-1', qty: 5, lots: [{ lot_id: 'L1', qty: 5 }] }, { item_key: 'OI-2', qty: 4 }],
    });

    const writes = strictTx.getWrites();
    for (const w of writes) assertNoUndefined(w.data);

    // 비LOT 품목의 update 데이터에는 lot 관련 키가 없음
    const nonLotUpdate = writes.find((w: any) => w.ref?.path?.includes('ITEM-2') || w.data?.item_id === 'ITEM-2');
    expect(nonLotUpdate).toBeDefined();
    expect(nonLotUpdate!.data.lot_assigned_qty).toBeUndefined();

    // Stats 문서 4필드 검증
    const statsWrite = writes.find((w) => w.ref?.path?.includes('LotMonthStats'));
    expect(statsWrite).toBeDefined();
    expect(statsWrite!.data).toMatchObject({
      lot_out_qty: { increment: 5 },
      assigned_qty: { increment: 5 },
      unassigned_qty: { increment: 0 },
      unassigned_shipments: { increment: 0 },
    });
  });
});
