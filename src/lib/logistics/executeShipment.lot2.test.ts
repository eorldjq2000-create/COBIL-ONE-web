import { describe, it, expect, vi } from 'vitest';
import { executeShipment } from './executeShipment';
import { splitLotPlanForUpdates } from '@/lib/inventory/lots/lotShipmentSplit';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  return {
    transaction,
    verifyUser: vi.fn(),
    checkWritePermission: vi.fn(),
    db: { collection: vi.fn(), runTransaction: vi.fn(async (cb: any) => cb(transaction)) },
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: vi.fn(async () => 'SH-2') }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS', increment: (n: number) => ({ increment: n }) },
}));

import { POST } from '@/app/api/logistics/shipments/route';

function assertNoUndefined(obj: any, path = '') {
  if (obj === undefined) throw new Error(`Found undefined at ${path}`);
  if (obj === null || typeof obj !== 'object') return;
  for (const k of Object.keys(obj)) assertNoUndefined(obj[k], path ? `${path}.${k}` : k);
}

describe('executeShipment.lot2 — attempt 2 검증 및 splitLotPlan 표 (엄격 목)', () => {
  const cc = 'COMP-A', whId = 'WH-1', soId = 'SO-1';

  function createTxMock(cfg: { lotRem?: number; isExpired?: boolean; isLotItem?: boolean }) {
    const isLot = cfg.isLotItem !== false, lotRem = cfg.lotRem ?? 10;
    const expDate = cfg.isExpired ? '2020-01-01' : '2029-12-31';
    const whItem = { id: 'ITEM-1', item_name: '테스트품목', quantity: 20, lot_assigned_qty: isLot ? lotRem : 0, lot_tracked: isLot, is_food: false };
    const lotDoc = { id: 'L1', lot_number: 'LOT-1', lot_scheme: 'V2', lot_remaining_qty: lotRem, hold_qty: 0, is_open: true, expiration_date: expDate, warehouse_id: whId, inventory_item_id: 'ITEM-1' };
    const store = new Map<string, any>([
      [`Companies/${cc}/SalesOrders/${soId}`, { order_number: 'SO-1', status: 'WAITING_SHIPMENT', branch_id: 'HQ' }],
      [`Companies/${cc}/Lists/${whId}/Items/ITEM-1`, whItem],
      [`Companies/${cc}/config/warehouse`, { lot_policy: 'WARN' }],
      [`Companies/${cc}/InventoryLots/L1`, lotDoc],
    ]);

    const sets: Array<{ ref: any; data: any }> = [], updates: Array<{ ref: any; data: any }> = [];
    const baseTx = {
      get: vi.fn(async (ref: any) => {
        const p = ref.path || ref.id || '';
        if (p.includes('config/warehouse')) return { exists: true, data: () => ({ lot_policy: 'WARN' }) };
        if (p.endsWith('/SKU-1') || p.endsWith('/SKU-2')) {
          return { exists: true, id: 'ITEM-1', ref: { path: `Companies/${cc}/Lists/${whId}/Items/ITEM-1` }, data: () => whItem };
        }
        if (p === `Companies/${cc}/SalesOrders/${soId}/Items`) {
          return { empty: false, docs: [
            { id: 'OI-1', ref: { path: `${p}/OI-1` }, data: () => ({ item_id: 'SKU-1', quantity: 10, shipped_qty: 0, price: 1000 }) },
            { id: 'OI-2', ref: { path: `${p}/OI-2` }, data: () => ({ item_id: 'SKU-2', quantity: 10, shipped_qty: 0, price: 1000 }) },
          ] };
        }
        if (p.includes('Serials')) {
          return { exists: false, empty: true, size: 0, docs: [] };
        }
        if (ref?.where || p.includes('InventoryLots')) {
          return { docs: isLot ? [{ id: 'L1', ref: { path: `Companies/${cc}/InventoryLots/L1` }, data: () => lotDoc }] : [], empty: !isLot };
        }
        if (store.has(p)) return { exists: true, id: ref.id, ref, data: () => store.get(p) };
        return { exists: false, empty: true, docs: [] };
      }),
      set: vi.fn((ref, data) => { sets.push({ ref, data }); assertNoUndefined(data, ref?.path); }),
      update: vi.fn((ref, data) => { updates.push({ ref, data }); assertNoUndefined(data, ref?.path); }),
      delete: vi.fn(),
    };
    const strictTx = new StrictTransaction(baseTx);
    const mockDb: any = {
      runTransaction: async (cb: any) => cb(strictTx),
      collection: (col: string) => ({
        doc: (id: string) => {
          const makeQuery = (p: string): any => ({ path: p, where: () => makeQuery(p), limit: () => makeQuery(p), get: () => baseTx.get({ path: p, where: true } as any) });
          const makeDoc = (p: string): any => ({
            id: p.split('/').pop(), path: p,
            collection: (sub: string) => ({
              path: `${p}/${sub}`,
              doc: (subId?: string) => makeDoc(`${p}/${sub}/${subId || 'AUTO'}`),
              where: () => makeQuery(`${p}/${sub}`), limit: () => makeQuery(`${p}/${sub}`), get: () => baseTx.get({ path: `${p}/${sub}` } as any),
            }),
          });
          return makeDoc(`${col}/${id}`);
        },
      }),
    };
    return { mockDb, sets, updates };
  }

  function opt(shipId: string, role = 'admin') {
    return {
      company_code: cc, salesOrderId: soId, warehouseId: whId, uid: 'u1', requestHash: 'h1', userBranch: 'HQ', userRole: role,
      shipmentNo: shipId, shipmentRef: { id: shipId, path: `Companies/${cc}/Shipments/${shipId}` },
      salesOrderRef: { id: soId, path: `Companies/${cc}/SalesOrders/${soId}`, collection: () => ({ path: `Companies/${cc}/SalesOrders/${soId}/Items` }) },
    };
  }

  it('① & ②: 같은 창고 품목 2줄 분배 (잔량 10 및 잔량 5)', async () => {
    const { mockDb, sets, updates } = createTxMock({ lotRem: 10 });
    const twoLines = [
      { item_key: 'OI-1', item_id: 'SKU-1', qty: 3, lots: [{ lot_id: 'L1', qty: 2 }] },
      { item_key: 'OI-2', item_id: 'SKU-2', qty: 3, lots: [{ lot_id: 'L1', qty: 2 }] },
    ];
    const res = await executeShipment(mockDb, {
      ...opt('SH-1'), lines: twoLines, lot: { lines: twoLines, lot_ack_unassigned: true },
    });

    const outMvs = sets.filter((s) => s.ref.path.includes('LotMovements') && s.data.type === 'OUT');
    const unassignMvs = sets.filter((s) => s.ref.path.includes('LotMovements') && s.data.type === 'OUT_UNASSIGNED');
    expect(outMvs.reduce((acc, m) => acc + m.data.qty, 0)).toBe(4);
    expect(unassignMvs.reduce((acc, m) => acc + m.data.qty, 0)).toBe(2);
    expect(unassignMvs.reduce((acc, m) => acc + m.data.open_qty, 0)).toBe(2);
    expect(updates.filter((u) => u.ref.path.includes('InventoryLots/L1')).pop()?.data.lot_remaining_qty).toBe(6);

    const shpSet = sets.find((s) => s.ref.path.includes('Shipments/SH-1'));
    const lineUnassignedSum = (shpSet?.data.items[0].lot_unassigned_qty || 0) + (shpSet?.data.items[1].lot_unassigned_qty || 0);
    expect(lineUnassignedSum).toBe(2);
    expect(res.lot_summary).toEqual([{ item_id: 'ITEM-1', assigned: 4, unassigned: 2 }]);

    const statsSet = sets.find((s) => s.ref.path.includes('LotMonthStats'));
    expect(statsSet?.data.assigned_qty).toEqual({ increment: 4 });
    expect(statsSet?.data.unassigned_qty).toEqual({ increment: 2 });

    const mock5 = createTxMock({ lotRem: 5 });
    await expect(executeShipment(mock5.mockDb, {
      ...opt('SH-2'), lines: twoLines, lot: { lines: twoLines, lot_ack_unassigned: true },
    })).resolves.toBeDefined();
  });

  it('③: splitLotPlanForUpdates 표 (1줄·2줄 앞줄몰림·2줄 0미지정·3줄)', () => {
    expect(splitLotPlanForUpdates({ consumes: [{ lot_id: 'L1', qty: 2 }], unassigned_qty: 1 }, [{ shipQty: 3 }]))
      .toEqual([{ consumes: [{ lot_id: 'L1', qty: 2 }], unassigned_qty: 1 }]);
    expect(splitLotPlanForUpdates({ consumes: [{ lot_id: 'L1', qty: 5 }], unassigned_qty: 1 }, [{ shipQty: 2 }, { shipQty: 4 }]))
      .toEqual([{ consumes: [{ lot_id: 'L1', qty: 2 }], unassigned_qty: 0 }, { consumes: [{ lot_id: 'L1', qty: 3 }], unassigned_qty: 1 }]);
    expect(splitLotPlanForUpdates({ consumes: [{ lot_id: 'L1', qty: 2 }, { lot_id: 'L2', qty: 4 }], unassigned_qty: 0 }, [{ shipQty: 3 }, { shipQty: 3 }]))
      .toEqual([{ consumes: [{ lot_id: 'L1', qty: 2 }, { lot_id: 'L2', qty: 1 }], unassigned_qty: 0 }, { consumes: [{ lot_id: 'L2', qty: 3 }], unassigned_qty: 0 }]);
    const p3 = splitLotPlanForUpdates({ consumes: [{ lot_id: 'L1', qty: 3 }, { lot_id: 'L2', qty: 2 }], unassigned_qty: 2 }, [{ shipQty: 2 }, { shipQty: 3 }, { shipQty: 2 }]);
    expect(p3).toEqual([
      { consumes: [{ lot_id: 'L1', qty: 2 }], unassigned_qty: 0 },
      { consumes: [{ lot_id: 'L1', qty: 1 }, { lot_id: 'L2', qty: 2 }], unassigned_qty: 0 },
      { consumes: [], unassigned_qty: 2 },
    ]);
  });

  it('④, ⑤, ⑥: lot_override 쓰기 조건 검증', async () => {
    const mNon = createTxMock({ isLotItem: false });
    const lineNon = [{ item_key: 'OI-1', item_id: 'SKU-1', qty: 2 }];
    await executeShipment(mNon.mockDb, { ...opt('SH-4', 'staff'), lines: lineNon, lot: { lines: lineNon, lot_override_reason: '   ' } });
    expect(mNon.sets.find((s) => s.ref.path.includes('Shipments/SH-4'))?.data.lot_override).toBeUndefined();

    const mVal = createTxMock({ isExpired: false });
    const lineVal = [{ item_key: 'OI-1', item_id: 'SKU-1', qty: 2, lots: [{ lot_id: 'L1', qty: 2 }] }];
    await executeShipment(mVal.mockDb, { ...opt('SH-5', 'admin'), lines: lineVal, lot: { lines: lineVal, lot_override_reason: '사유제출' } });
    expect(mVal.sets.find((s) => s.ref.path.includes('Shipments/SH-5'))?.data.lot_override).toBeUndefined();

    const mExp = createTxMock({ isExpired: true });
    await executeShipment(mExp.mockDb, { ...opt('SH-6', 'admin'), lines: lineVal, lot: { lines: lineVal, lot_override_reason: '  긴급승인  ' } });
    expect(mExp.sets.find((s) => s.ref.path.includes('Shipments/SH-6'))?.data.lot_override).toEqual({ reason: '긴급승인', by: 'u1', at: expect.any(Date) });
  });

  it('⑦: 라우트 override null·123·false 및 ack "yes" 유효성 실패 (400)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: cc, branch: 'HQ', role: 'admin' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.db.collection.mockReturnValue({ doc: () => ({ collection: () => ({ doc: () => ({ get: async () => ({ exists: true, data: () => ({ is_deleted: false }) }) }) }) }) });
    const p = { salesOrderId: 'SO-1', warehouseId: 'WH-1', lines: [{ item_key: 'OI-1', item_id: 'ITEM-1', qty: 2 }] };

    for (const ov of [null, 123, false]) {
      const res = await POST(new NextRequest('http://localhost:3000/api/logistics/shipments', { method: 'POST', body: JSON.stringify({ ...p, lot_override_reason: ov }) }));
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('LOT_OVERRIDE_REASON_INVALID');
    }
    const resAck = await POST(new NextRequest('http://localhost:3000/api/logistics/shipments', { method: 'POST', body: JSON.stringify({ ...p, lot_ack_unassigned: 'yes' }) }));
    expect(resAck.status).toBe(400);
    expect((await resAck.json()).code).toBe('LOT_ACK_INVALID');
  });

  it('⑧: at·kst_date·shipped_date 가 동일 nowMs 기준', async () => {
    const fixedNow = 1799999999000, realNow = Date.now;
    Date.now = () => fixedNow;
    try {
      const { mockDb, sets } = createTxMock({ lotRem: 10 });
      const line8 = [{ item_key: 'OI-1', item_id: 'SKU-1', qty: 2, lots: [{ lot_id: 'L1', qty: 2 }] }];
      await executeShipment(mockDb, { ...opt('SH-8'), lines: line8, lot: { lines: line8 } });
      const mv = sets.find((s) => s.ref.path.includes('LotMovements') && s.data.type === 'OUT');
      expect(mv?.data.at.getTime()).toBe(fixedNow);
      expect(mv?.data.shipped_date).toBe('2027-01-15');
    } finally {
      Date.now = realNow;
    }
  });
});
