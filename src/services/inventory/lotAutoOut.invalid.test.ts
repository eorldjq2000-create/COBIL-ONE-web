import { describe, it, expect, vi } from 'vitest';
import { correctAutoOut } from './lotAutoOut';
import * as applyModule from '@/lib/inventory/lots/applyLotOnly';

function createMockDb(store: any, writes: any[] = []) {
  const getDoc = (path: string) => {
    const parts = path.split('/');
    const [, cc, c2, id2, , id3] = parts;
    if (c2 === 'LotMovements') {
      const m = store.movements?.get(id2) || (store.movement?.id === id2 ? store.movement : null);
      return { id: id2, path, exists: Boolean(m && (!m.company_code || m.company_code === cc)), data: () => m };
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
          if (ref.path?.includes('LotMovements')) {
            const m = store.movements?.get(ref.id) || store.movement;
            if (m) Object.assign(m, data);
          }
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

describe('lotAutoOut invalid cases (L6-4)', () => {
  const staffActor = { uid: 'u2', role: 'staff', company_code: 'CC', name: 'Staff', rank: 'Staff', branch_code: 'HQ', userData: { role: 'staff', branch_code: 'HQ' } };
  const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();

  function makeFixture(): any {
    return {
      movement: {
        id: 'MV-AO-1', type: 'AUTO_OUT', unresolved: true, qty: 5, warehouse_id: 'W1', inventory_item_id: 'I1',
        consumes: [{ lot_id: 'L1', lot_number: 'N1', qty: 5, open_qty: 5 }],
      },
      item: { id: 'I1', quantity: 20, lot_assigned_qty: 15, is_food: false },
      lots: [
        { id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 10, hold_qty: 0, is_open: true, warehouse_id: 'W1', inventory_item_id: 'I1', expiration_date: '2026-12-31' },
        { id: 'L2', lot_scheme: 'V2', lot_remaining_qty: 5, hold_qty: 0, is_open: true, warehouse_id: 'W1', inventory_item_id: 'I1', expiration_date: '2026-12-31' },
      ],
      keys: new Map(),
    };
  }

  const invalidConsumesVariations: Array<{ label: string; value: any }> = [
    { label: 'undefined', value: undefined },
    { label: 'string', value: '5' },
    { label: 'null', value: null },
  ];

  for (const { label, value } of invalidConsumesVariations) {
    it(`정정 대상 consumes의 open_qty가 ${label}이면 409 MOVEMENT_INVALID 및 쓰기 0`, async () => {
      const store = makeFixture();
      if (value === undefined) {
        delete store.movement.consumes[0].open_qty;
      } else {
        store.movement.consumes[0].open_qty = value;
      }
      const writes: any[] = [];
      const db = createMockDb(store, writes);

      await expect(
        correctAutoOut(db, staffActor, {
          from_lot: 'L1', to_lot: 'L2', qty: 3, resolves_id: 'MV-AO-1', reason: '정정', idem_key: `k-c-${label}`,
        }, nowMs)
      ).rejects.toMatchObject({ code: 'MOVEMENT_INVALID', status: 409 });

      expect(writes).toHaveLength(0);
    });
  }

  it('applyLotOnlyInTx lotUpdates에 to_lot 누락 시 500 LOT_UPDATE_MISSING 및 tx.update·writeMoveKey 쓰기 0', async () => {
    const store = makeFixture();
    const writes: any[] = [];
    const db = createMockDb(store, writes);

    const spy = vi.spyOn(applyModule, 'applyLotOnlyInTx').mockReturnValueOnce({
      lotUpdates: [{ lotId: 'L1', lot_remaining_qty: 13, is_open: true }],
      movementExtra: {},
    } as any);

    await expect(
      correctAutoOut(db, staffActor, {
        from_lot: 'L1', to_lot: 'L2', qty: 3, resolves_id: 'MV-AO-1', reason: '정정', idem_key: 'k-missing-to',
      }, nowMs)
    ).rejects.toMatchObject({ code: 'LOT_UPDATE_MISSING', status: 500 });

    spy.mockRestore();

    expect(writes.some(w => w.ref.path?.includes('LotMovements'))).toBe(false);
    expect(writes.some(w => w.ref.path?.includes('LotMoveKeys'))).toBe(false);
  });

  it('applyLotOnlyInTx lot_remaining_qty가 undefined 시 500 LOT_UPDATE_MISSING 및 tx.update·writeMoveKey 쓰기 0', async () => {
    const store = makeFixture();
    const writes: any[] = [];
    const db = createMockDb(store, writes);

    const spy = vi.spyOn(applyModule, 'applyLotOnlyInTx').mockReturnValueOnce({
      lotUpdates: [
        { lotId: 'L1', lot_remaining_qty: undefined, is_open: true },
        { lotId: 'L2', lot_remaining_qty: 2, is_open: true },
      ],
      movementExtra: {},
    } as any);

    await expect(
      correctAutoOut(db, staffActor, {
        from_lot: 'L1', to_lot: 'L2', qty: 3, resolves_id: 'MV-AO-1', reason: '정정', idem_key: 'k-undef-qty',
      }, nowMs)
    ).rejects.toMatchObject({ code: 'LOT_UPDATE_MISSING', status: 500 });

    spy.mockRestore();

    expect(writes.some(w => w.ref.path?.includes('LotMovements'))).toBe(false);
    expect(writes.some(w => w.ref.path?.includes('LotMoveKeys'))).toBe(false);
  });

  it('정상 정정: { from_remaining, to_remaining, open_qty } 응답 모양', async () => {
    const store = makeFixture();
    const writes: any[] = [];
    const db = createMockDb(store, writes);

    const res = await correctAutoOut(db, staffActor, {
      from_lot: 'L1', to_lot: 'L2', qty: 3, resolves_id: 'MV-AO-1', reason: '실제 LOT 정정', idem_key: 'k-valid',
    }, nowMs);

    expect(res).toEqual({ from_remaining: 13, to_remaining: 2, open_qty: 2 });
    expect(store.movement.unresolved).toBe(true);
  });
});
