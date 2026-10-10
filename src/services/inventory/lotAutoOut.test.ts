import { describe, it, expect } from 'vitest';
import { confirmAutoOut, correctAutoOut } from './lotAutoOut';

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
            const id = ref.path.split('/').pop();
            const m = store.movements?.get(id) || store.movement;
            if (m) Object.assign(m, data);
          }
          if (ref.path?.includes('InventoryLots')) {
            const lot = (store.lots || []).find((l: any) => ref.path.endsWith(l.id));
            if (lot) Object.assign(lot, data);
          }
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

describe('lotAutoOut service', () => {
  const adminActor = { uid: 'u1', role: 'admin', company_code: 'CC', name: 'Admin', rank: 'Manager', branch_code: 'HQ', userData: { role: 'admin', branch_code: 'HQ' } };
  const staffActor = { uid: 'u2', role: 'staff', company_code: 'CC', name: 'Staff', rank: 'Staff', branch_code: 'HQ', userData: { role: 'staff', branch_code: 'HQ' } };
  const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();

  function makeFixture(): any {
    return {
      movement: { id: 'MV-AO-1', type: 'AUTO_OUT', unresolved: true, qty: 5, warehouse_id: 'W1', inventory_item_id: 'I1', consumes: [{ lot_id: 'L1', lot_number: 'N1', qty: 5, open_qty: 5 }] },
      item: { id: 'I1', quantity: 20, lot_assigned_qty: 15, is_food: false },
      lots: [
        { id: 'L1', lot_scheme: 'V2', lot_remaining_qty: 10, hold_qty: 0, is_open: true, warehouse_id: 'W1', inventory_item_id: 'I1', expiration_date: '2026-12-31' },
        { id: 'L2', lot_scheme: 'V2', lot_remaining_qty: 5, hold_qty: 0, is_open: true, warehouse_id: 'W1', inventory_item_id: 'I1', expiration_date: '2026-12-31' },
      ],
      keys: new Map(),
    };
  }

  it('confirmAutoOut 정상: 모든 consumes open_qty 0, unresolved false, LOT/품목 쓰기 0', async () => {
    const store = makeFixture(), writes: any[] = [], db = createMockDb(store, writes);
    const res = await confirmAutoOut(db, staffActor, 'MV-AO-1', nowMs);
    expect(res).toEqual({ unresolved: false });
    expect(store.movement.unresolved).toBe(false);
    expect(store.movement.consumes[0].open_qty).toBe(0);
    expect(writes.some(w => w.ref.path.includes('Items'))).toBe(false);
    expect(writes.some(w => w.ref.path.includes('InventoryLots'))).toBe(false);

    // 2번째 호출: 상태 불변, 쓰기 0
    const writes2: any[] = [];
    const res2 = await confirmAutoOut(createMockDb(store, writes2), staffActor, 'MV-AO-1', nowMs);
    expect(res2).toEqual({ unresolved: false });
    expect(writes2).toHaveLength(0);
  });

  it('correctAutoOut 정상: L1->L2 3개 정정 시 잔량 반영, open_qty 감소, 모두 0 시 unresolved false', async () => {
    const store = makeFixture(), writes: any[] = [], db = createMockDb(store, writes);
    const res = await correctAutoOut(db, staffActor, {
      from_lot: 'L1', to_lot: 'L2', qty: 3, resolves_id: 'MV-AO-1', reason: '실제 LOT 정정', idem_key: 'key-corr-1',
    }, nowMs);

    expect(res).toEqual({ from_remaining: 13, to_remaining: 2, open_qty: 2 });
    expect(store.lots[0].lot_remaining_qty).toBe(13);
    expect(store.lots[1].lot_remaining_qty).toBe(2);
    expect(store.item.lot_assigned_qty).toBe(15); // A 불변
    expect(store.movement.unresolved).toBe(true);

    // 나머지 2개 마저 정정 -> unresolved false
    const resFinal = await correctAutoOut(db, staffActor, {
      from_lot: 'L1', to_lot: 'L2', qty: 2, resolves_id: 'MV-AO-1', reason: '나머지 정정', idem_key: 'key-corr-2',
    }, nowMs);
    expect(resFinal.open_qty).toBe(0);
    expect(store.movement.unresolved).toBe(false);
  });

  it('from LOT이 자동 차감으로 잔량 0 및 닫힌 상태(is_open: false)에서도 정정 성공', async () => {
    const store = makeFixture();
    store.lots[0].lot_remaining_qty = 0;
    store.lots[0].is_open = false;
    store.item.lot_assigned_qty = 5; // sigma = L2(5)
    const db = createMockDb(store);

    const res = await correctAutoOut(db, staffActor, {
      from_lot: 'L1', to_lot: 'L2', qty: 3, resolves_id: 'MV-AO-1', reason: '닫힌 LOT 복원 정정', idem_key: 'key-reopen',
    }, nowMs);

    expect(res.from_remaining).toBe(3);
    expect(store.lots[0].is_open).toBe(true);
  });

  it('규칙 및 한도 검사: AUTO_OUT_FIX_OVER, LOT_INVALID, LOT_SHORT, 만료/보류 권한, 식품', async () => {
    const store = makeFixture(), writes: any[] = [], db = createMockDb(store, writes);

    await expect(correctAutoOut(db, staffActor, { from_lot: 'L1', to_lot: 'L2', qty: 6, resolves_id: 'MV-AO-1', reason: '초과', idem_key: 'k1' }, nowMs)).rejects.toThrow('AUTO_OUT_FIX_OVER');
    await expect(correctAutoOut(db, staffActor, { from_lot: 'L-UNKNOWN', to_lot: 'L2', qty: 1, resolves_id: 'MV-AO-1', reason: '없는 LOT', idem_key: 'k2' }, nowMs)).rejects.toThrow('LOT_INVALID');
    store.movement.consumes[0].open_qty = 10;
    await expect(correctAutoOut(db, staffActor, { from_lot: 'L1', to_lot: 'L2', qty: 8, resolves_id: 'MV-AO-1', reason: 'to 부족', idem_key: 'k3' }, nowMs)).rejects.toThrow('LOT_SHORT');
    store.movement.consumes[0].open_qty = 5;

    store.lots[1].expiration_date = '2026-10-01'; // to LOT 만료
    await expect(correctAutoOut(db, staffActor, { from_lot: 'L1', to_lot: 'L2', qty: 2, resolves_id: 'MV-AO-1', reason: '만료 to', idem_key: 'k4' }, nowMs)).rejects.toThrow('LOT_PERMISSION_DENIED');
    await correctAutoOut(db, adminActor, { from_lot: 'L1', to_lot: 'L2', qty: 2, resolves_id: 'MV-AO-1', reason: '관리자 승인', idem_key: 'k5' }, nowMs);
    store.lots[1].expiration_date = '2026-12-31';

    const sFood = makeFixture(), dbFood = createMockDb(sFood);
    sFood.item.is_food = true;
    await expect(correctAutoOut(dbFood, staffActor, { from_lot: 'L1', to_lot: 'L2', qty: 1, resolves_id: 'MV-AO-1', reason: '식품', idem_key: 'k6' }, nowMs)).rejects.toThrow('LOT_OP_INVALID');

    await expect(correctAutoOut(db, staffActor, { from_lot: 'L1', to_lot: 'L1', qty: 1, resolves_id: 'MV-AO-1', reason: '동일', idem_key: 'k7' }, nowMs)).rejects.toThrow('LOT_SAME');
  });

  it('상태 및 멱등/격리: ALREADY_RESOLVED, 멱등 재실행 및 충돌, 지점/회사 격리', async () => {
    const store = makeFixture(), db = createMockDb(store);
    store.movement.unresolved = false;
    await expect(correctAutoOut(db, staffActor, { from_lot: 'L1', to_lot: 'L2', qty: 1, resolves_id: 'MV-AO-1', reason: '사유', idem_key: 'k-res' }, nowMs)).rejects.toThrow('ALREADY_RESOLVED');
    store.movement.unresolved = true;

    const id1 = await correctAutoOut(db, staffActor, { from_lot: 'L1', to_lot: 'L2', qty: 2, resolves_id: 'MV-AO-1', reason: '사유', idem_key: 'k-id' }, nowMs);
    const id2 = await correctAutoOut(db, staffActor, { from_lot: 'L1', to_lot: 'L2', qty: 2, resolves_id: 'MV-AO-1', reason: '사유', idem_key: 'k-id' }, nowMs);
    expect(id2).toEqual(id1);
    await expect(correctAutoOut(db, staffActor, { from_lot: 'L1', to_lot: 'L2', qty: 1, resolves_id: 'MV-AO-1', reason: '다른사유', idem_key: 'k-id' }, nowMs)).rejects.toThrow('IDEMPOTENCY_CONFLICT');

    const otherStore = makeFixture(); otherStore.movement.company_code = 'OTHER';
    await expect(correctAutoOut(createMockDb(otherStore), staffActor, { from_lot: 'L1', to_lot: 'L2', qty: 1, resolves_id: 'MV-AO-1', reason: '사유', idem_key: 'k-other' }, nowMs)).rejects.toThrow('MOVEMENT_NOT_FOUND');
    await expect(confirmAutoOut(createMockDb(otherStore), staffActor, 'MV-AO-1', nowMs)).rejects.toThrow('MOVEMENT_NOT_FOUND');

    const brStore = makeFixture(); brStore.switchOn = true; brStore.movement.branch_uid = 'BR-99';
    const brActor = { uid: 'u3', role: 'staff', company_code: 'CC', name: 'Br', rank: 'Staff', branch_code: 'BR-1', userData: { role: 'staff', branch_uid: 'BR-1' } };
    await expect(correctAutoOut(createMockDb(brStore), brActor, { from_lot: 'L1', to_lot: 'L2', qty: 1, resolves_id: 'MV-AO-1', reason: '사유', idem_key: 'k-br' }, nowMs)).rejects.toThrow('MOVEMENT_NOT_FOUND');
    await expect(confirmAutoOut(createMockDb(brStore), brActor, 'MV-AO-1', nowMs)).rejects.toThrow('MOVEMENT_NOT_FOUND');
  });
});
