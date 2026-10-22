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

describe('lotUnassignedAssign invalid cases (L6-4)', () => {
  const adminActor = { uid: 'u1', role: 'admin', company_code: 'CC', name: 'Admin', rank: 'Manager', branch_code: 'HQ', userData: { role: 'admin', branch_code: 'HQ' } };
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

  const invalidVariations: Array<{ label: string; value: any }> = [
    { label: 'undefined', value: undefined },
    { label: 'string', value: '5' },
    { label: 'null', value: null },
    { label: 'NaN', value: NaN },
    { label: 'Infinity', value: Infinity },
  ];

  for (const { label, value } of invalidVariations) {
    it(`unresolved:true movement의 open_qty가 ${label}이면 409 MOVEMENT_INVALID 및 쓰기 0`, async () => {
      const store = makeFixture();
      if (value === undefined) {
        delete store.movement.open_qty;
      } else {
        store.movement.open_qty = value;
      }
      const writes: any[] = [];
      const db = createMockDb(store, writes);

      await expect(
        assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: `k-inv-${label}` }, nowMs)
      ).rejects.toMatchObject({ code: 'MOVEMENT_INVALID', status: 409 });

      expect(writes).toHaveLength(0);
    });
  }

  it('unresolved:false + open_qty 없음: 409 ALREADY_RESOLVED 및 쓰기 0 (순서 2)', async () => {
    const store = makeFixture();
    store.movement.unresolved = false;
    delete store.movement.open_qty;
    const writes: any[] = [];
    const db = createMockDb(store, writes);

    await expect(
      assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-unresolved-false' }, nowMs)
    ).rejects.toMatchObject({ code: 'ALREADY_RESOLVED', status: 409 });

    expect(writes).toHaveLength(0);
  });

  it('unresolved:true, open_qty:0: 409 ALREADY_RESOLVED 및 쓰기 0 (순서 4)', async () => {
    const store = makeFixture();
    store.movement.open_qty = 0;
    const writes: any[] = [];
    const db = createMockDb(store, writes);

    await expect(
      assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-zero-qty' }, nowMs)
    ).rejects.toMatchObject({ code: 'ALREADY_RESOLVED', status: 409 });

    expect(writes).toHaveLength(0);
  });

  it('정상 open_qty:5 배정: { open_qty: 0, assigned: 5 }', async () => {
    const store = makeFixture();
    const writes: any[] = [];
    const db = createMockDb(store, writes);

    const res = await assignUnassigned(db, adminActor, 'MV-1', { picks: [{ lot_id: 'L1', qty: 5 }], idem_key: 'k-normal' }, nowMs);
    expect(res).toEqual({ open_qty: 0, assigned: 5 });
    expect(store.movement.open_qty).toBe(0);
    expect(store.movement.unresolved).toBe(false);
  });
});
