import { describe, it, expect } from 'vitest';
import { assignUnassigned } from './lotUnassignedAssign';

function createMockDb(store: any, writes: any[] = []) {
  const getDoc = (path: string) => {
    const parts = path.split('/');
    const [, cc, c2, id2, , id3] = parts;
    if (c2 === 'LotMovements') {
      const m = store.movement;
      return { id: id2, path, exists: Boolean(m && (!m.company_code || m.company_code === cc)), data: () => m };
    }
    if (c2 === 'Shipments') {
      const s = store.shipment;
      return { id: id2, path, exists: Boolean(s && (!s.company_code || s.company_code === cc)), data: () => s };
    }
    if (c2 === 'LotMoveKeys') {
      const k = store.keys?.get(id2);
      return { id: id2, path, exists: Boolean(k), data: () => k };
    }
    if (c2 === 'Lists') {
      const it = store.item;
      return { id: id3, path, firestore: mockDb, exists: Boolean(it && (!it.company_code || it.company_code === cc)), data: () => it };
    }
    if (c2 === 'InventoryLots') {
      const l = (store.lots || []).find((x: any) => x.id === id2);
      return { id: id2, path, exists: Boolean(l), data: () => l };
    }
    if (!c2) return { id: cc, exists: true, data: () => ({ branch_isolation: Boolean(store.switchOn) }) };
    return { id: id2, path, exists: false, data: () => null };
  };

  const makeQuery = () => {
    const q: any = {
      where: () => q, limit: () => q,
      get: async () => ({ docs: (store.lots || []).filter((l: any) => l.is_open !== false).map((l: any) => ({ id: l.id, ...l, data: () => l })) }),
    };
    return q;
  };

  const mockDb: any = {
    collection: (col: string) => ({
      doc: (docId?: string) => {
        const p1 = `${col}/${docId || 'auto'}`;
        return {
          id: docId || 'auto', path: p1, get: async () => getDoc(p1),
          collection: (subCol: string) => ({
            doc: (subId?: string) => {
              const p2 = `${p1}/${subCol}/${subId || 'auto'}`;
              return {
                id: subId || 'auto', path: p2, get: async () => getDoc(p2),
                collection: () => ({ doc: (id3?: string) => ({ id: id3 || 'auto', path: `${p2}/Items/${id3 || 'auto'}`, get: async () => getDoc(`${p2}/Items/${id3 || 'auto'}`) }) }),
              };
            },
            where: () => makeQuery(),
          }),
        };
      },
    }),
    runTransaction: async (cb: any) => {
      let writesStarted = false;
      const tx = {
        get: async (ref: any) => {
          if (writesStarted) throw new Error('READ_AFTER_WRITE');
          if (ref && 'limit' in ref) return ref.get();
          return getDoc(ref.path || '');
        },
        update: (ref: any, data: any) => {
          writesStarted = true;
          writes.push({ type: 'update', ref, data });
          if (ref.path?.includes('LotMovements')) Object.assign(store.movement, data);
          if (ref.path?.includes('Shipments')) Object.assign(store.shipment, data);
          if (ref.path?.includes('InventoryLots')) (store.lots || []).forEach((l: any) => { if (ref.path.endsWith(l.id)) Object.assign(l, data); });
          if (ref.path?.includes('Items')) Object.assign(store.item, data);
        },
        set: (ref: any, data: any) => {
          writesStarted = true;
          writes.push({ type: 'set', ref, data });
          if (ref.path?.includes('LotMoveKeys')) store.keys?.set(ref.id, data);
        },
      };
      return cb(tx);
    },
  };
  return mockDb;
}

describe('lotUnassignedAssign service', () => {
  const adminActor = { uid: 'u1', role: 'admin', company_code: 'CC', name: 'Admin', rank: 'Manager', branch_code: 'HQ', userData: { role: 'admin', branch_code: 'HQ' } };
  const staffActor = { uid: 'u2', role: 'staff', company_code: 'CC', name: 'Staff', rank: 'Staff', branch_code: 'HQ', userData: { role: 'staff', branch_code: 'HQ' } };
  const brStaffActor = { uid: 'u3', role: 'staff', company_code: 'CC', name: 'BrStaff', rank: 'Staff', branch_code: 'BR-1', userData: { role: 'staff', branch_uid: 'BR-1' } };
  const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();

  function makeFixture(): any {
    return {
      movement: { id: 'MV-1', type: 'OUT_UNASSIGNED', open_qty: 5, unresolved: true, warehouse_id: 'W1', inventory_item_id: 'I1', shipment_id: 'SH-1', shipment_no: 'SNO-1', shipped_date: '2026-10-09' },
      shipment: { id: 'SH-1', items: [{ inventory_item_id: 'I1', inventory_list_id: 'W1', lot_unassigned_qty: 5, lots: [] }] },
      item: { id: 'I1', quantity: 20, lot_assigned_qty: 15, is_food: false },
      lots: [{ id: 'L1', lot_scheme: 'V2', lot_number: 'N1', lot_remaining_qty: 15, hold_qty: 0, is_open: true, expiration_date: '2026-12-31' }],
      keys: new Map(),
    };
  }

  it('정상 사후 배정: 출하 줄 lots 추가, open_qty 0, unresolved false, LOT 및 통계 갱신', async () => {
    const store = makeFixture(), writes: any[] = [], db = createMockDb(store, writes);
    const res = await assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'key-1' }, nowMs);
    expect(res).toEqual({ open_qty: 0, assigned: 5 });
    expect(store.movement.open_qty).toBe(0);
    expect(store.movement.unresolved).toBe(false);
    expect(store.shipment.items[0].lots).toEqual([{ lot_id: 'L1', qty: 5 }]);
    expect(store.shipment.items[0].lot_unassigned_qty).toBe(0);
    expect(store.item.lot_assigned_qty).toBe(10);
    expect(store.lots[0].lot_remaining_qty).toBe(10);
    expect(writes.some(w => w.ref.path.includes('LotMonthStats'))).toBe(true);
    expect(writes.find(w => w.data?.type === 'RETRO_OUT')?.data.resolves_id).toBe('MV-1');
  });

  it('부분 배정 (3 of 5) 후 나머지 2 배정', async () => {
    const store = makeFixture(), db = createMockDb(store);
    const p1 = await assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 3 }], idem_key: 'key-p1' }, nowMs);
    expect(p1).toEqual({ open_qty: 2, assigned: 3 });
    expect(store.movement.unresolved).toBe(true);
    const p2 = await assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 2 }], idem_key: 'key-p2' }, nowMs);
    expect(p2).toEqual({ open_qty: 0, assigned: 2 });
    expect(store.movement.unresolved).toBe(false);
  });

  it('두 줄에 걸친 배정 (2+3)', async () => {
    const store = makeFixture();
    store.shipment.items = [{ inventory_item_id: 'I1', inventory_list_id: 'W1', lot_unassigned_qty: 2 }, { inventory_item_id: 'I1', inventory_list_id: 'W1', lot_unassigned_qty: 3 }];
    const db = createMockDb(store);
    const res = await assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'key-2lines' }, nowMs);
    expect(res.assigned).toBe(5);
    expect(store.shipment.items[0].lot_unassigned_qty).toBe(0);
    expect(store.shipment.items[1].lot_unassigned_qty).toBe(0);
  });

  it('경계 및 규칙 검사: 초과 배정, 식품 거부, 만료, 보류, 잔량 부족, mismatch', async () => {
    const store = makeFixture(), writes: any[] = [], db = createMockDb(store, writes);
    await expect(assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 6 }], idem_key: 'k-over' }, nowMs)).rejects.toThrow('ASSIGN_OVER');
    expect(writes).toHaveLength(0);

    store.item.is_food = true;
    await expect(assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-food' }, nowMs)).rejects.toThrow('LOT_FOOD_NO_RETRO');
    store.item.is_food = false;

    store.lots[0].expiration_date = '2026-10-08';
    await expect(assignUnassigned(db, staffActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-exp1' }, nowMs)).rejects.toThrow('LOT_EXPIRED_OVERRIDE_REQUIRED');
    await assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], override_reason: '승인', idem_key: 'k-exp2' }, nowMs);
    store.lots[0].expiration_date = '2026-12-31';

    const s2 = makeFixture(), db2 = createMockDb(s2);
    s2.lots[0].hold_qty = 10; s2.lots[0].lot_remaining_qty = 10; s2.item.lot_assigned_qty = 10;
    await expect(assignUnassigned(db2, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-hld' }, nowMs)).rejects.toThrow('LOT_HELD');
    s2.lots[0].hold_qty = 0; s2.lots[0].lot_remaining_qty = 2; s2.item.lot_assigned_qty = 2;
    await expect(assignUnassigned(db2, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-short' }, nowMs)).rejects.toThrow('LOT_SHORT');

    const s3 = makeFixture(), db3 = createMockDb(s3);
    s3.shipment.items[0].lot_unassigned_qty = 3;
    await expect(assignUnassigned(db3, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-mismatch' }, nowMs)).rejects.toThrow('SHIPMENT_LINE_MISMATCH');
  });

  it('기록 부재 및 상태 예외: 이미 해결, 다른 타입, 삭제된 출하, 격리, 멱등/충돌, 변형 picks', async () => {
    const store = makeFixture(), db = createMockDb(store);
    store.movement.unresolved = false;
    await expect(assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-res' }, nowMs)).rejects.toThrow('ALREADY_RESOLVED');
    store.movement.unresolved = true; store.movement.type = 'OUT';
    await expect(assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-type' }, nowMs)).rejects.toThrow('MOVEMENT_NOT_FOUND');
    store.movement.type = 'OUT_UNASSIGNED';

    const noShipStore = makeFixture(); noShipStore.shipment = null;
    await expect(assignUnassigned(createMockDb(noShipStore), adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-noship' }, nowMs)).rejects.toThrow('SHIPMENT_MISSING');

    const brStore = makeFixture(); brStore.switchOn = true; brStore.shipment.branch_uid = 'BR-99';
    await expect(assignUnassigned(createMockDb(brStore), brStaffActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-br' }, nowMs)).rejects.toThrow('MOVEMENT_NOT_FOUND');

    const otherCcStore = makeFixture(); otherCcStore.movement.company_code = 'OTHER';
    await expect(assignUnassigned(createMockDb(otherCcStore), adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-cc' }, nowMs)).rejects.toThrow('MOVEMENT_NOT_FOUND');

    const id1 = await assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-idem' }, nowMs);
    const id2 = await assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-idem' }, nowMs);
    expect(id2).toEqual(id1);
    await expect(assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 1 }], idem_key: 'k-idem' }, nowMs)).rejects.toThrow('IDEMPOTENCY_CONFLICT');

    await expect(assignUnassigned(db, adminActor, 'MV-1', { picks: [], idem_key: 'k-bad1' }, nowMs)).rejects.toThrow('INVALID_PICKS');
    await expect(assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 0 }], idem_key: 'k-bad2' }, nowMs)).rejects.toThrow('INVALID_PICKS');
  });

  it('동시 배정 2회 시 한쪽만 성공하고 LOT 잔량은 1번만 감소', async () => {
    const store = makeFixture(), db = createMockDb(store);
    const call1 = assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'tx-1' }, nowMs);
    const call2 = assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'tx-2' }, nowMs);
    const results = await Promise.allSettled([call1, call2]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
    expect(store.lots[0].lot_remaining_qty).toBe(10);
  });
});
