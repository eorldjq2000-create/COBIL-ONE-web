import { describe, it, expect } from 'vitest';
import { assignStock } from './lotAssign';
import { computeLotDocId } from '@/lib/inventory/lots/lotDocId';

function createMockDb(store: { item?: any; lots?: Map<string, any>; keys?: Map<string, any>; truncated?: boolean }, writes: any[] = []) {
  const makeDocs = () => {
    const docs = Array.from(store.lots?.values() || [])
      .filter((l) => l.lot_scheme === 'V2' && l.is_open === true)
      .map((l) => ({ id: l.id, data: () => l }));
    if (store.truncated) {
      while (docs.length < 201) docs.push({ id: `OVER_${docs.length}`, data: () => ({ lot_scheme: 'V2', is_open: true }) } as any);
    }
    return docs;
  };

  return {
    collection: (_c1: string) => ({
      doc: (_d1: string) => ({
        collection: (c2: string) => ({
          doc: (d2: string) => ({
            collection: (c3: string) => ({
              doc: (d3: string) => ({
                id: d3,
                path: `Companies/CC/Lists/${d2}/Items/${d3}`,
                parent: { id: c3, parent: { id: d2 } },
                get: async () => ({ exists: Boolean(store.item), data: () => store.item }),
              }),
            }),
            id: d2,
            path: `Companies/CC/${c2}/${d2}`,
            get: async () => {
              if (c2 === 'LotMoveKeys') {
                const hasKey = store.keys?.has(d2);
                return { exists: Boolean(hasKey), data: () => store.keys?.get(d2) };
              }
              const hasLot = store.lots?.has(d2);
              return { exists: Boolean(hasLot), data: () => store.lots?.get(d2) };
            },
          }),
          where: () => ({
            where: () => ({
              where: () => ({
                where: () => ({
                  limit: () => ({
                    get: async () => ({ docs: makeDocs() }),
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    }),
    runTransaction: async (cb: any) => {
      let writesStarted = false;
      const tx = {
        get: async (ref: any) => {
          if (writesStarted) throw new Error('READ_AFTER_WRITE');
          return ref.get();
        },
        update: (ref: any, data: any) => {
          writesStarted = true;
          writes.push({ type: 'update', ref, data });
        },
        set: (ref: any, data: any) => {
          writesStarted = true;
          writes.push({ type: 'set', ref, data });
        },
      };
      return cb(tx);
    },
  };
}

describe('lotAssign service', () => {
  const actor = { uid: 'u1', role: 'admin', company_code: 'CC', name: 'Tester', rank: 'Manager', branch_code: 'HQ', userData: {} };
  const baseItem = { quantity: 100, lot_assigned_qty: 0, lot_tracked: true, company_code: 'CC', item_name: 'ItemA' };
  const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();

  it('1. 정상: 새 번호 2줄 부여 → 새 문서 2개 set, assignedQty 증가, 품목 quantity 변화 0', async () => {
    const writes: any[] = [];
    const db = createMockDb({ item: { ...baseItem }, lots: new Map(), keys: new Map() }, writes);
    const body = {
      warehouse_id: 'W1', item_id: 'I1', idem_key: 'idem_1234567890123456',
      lots: [{ lot_number: 'LOT-A', qty: 10 }, { lot_number: 'LOT-B', qty: 15 }],
    };
    const res = await assignStock(db, actor, body, nowMs);
    expect(res.lots_created).toHaveLength(2);
    expect(res.lot_assigned_qty).toBe(25);
    expect(res.unassigned).toBe(75);

    const itemUpdate = writes.find((w) => w.type === 'update' && w.data.lot_assigned_qty !== undefined);
    expect(itemUpdate?.data.lot_assigned_qty).toBe(25);
    expect('quantity' in (itemUpdate?.data || {})).toBe(false);

    const mvs = writes.filter((w) => w.type === 'set' && w.data.type === 'ASSIGN');
    expect(mvs).toHaveLength(2);
    expect(mvs[0].data.warehouse_id).toBe('W1');
    expect(mvs[0].data.inventory_item_id).toBe('I1');
    expect(mvs[0].data.month).toBe('2026-10');
  });

  it('2. 같은 번호 재부여(열린 LOT 에 더하기) 및 닫힌 LOT(잔량 0) 재부여', async () => {
    const lotId1 = computeLotDocId('W1', 'I1', 'LOT-OPEN');
    const lotId2 = computeLotDocId('W1', 'I1', 'LOT-CLOSED');
    const lotsMap = new Map([
      [lotId1, { id: lotId1, lot_scheme: 'V2', lot_remaining_qty: 10, quantity: 10, is_open: true, inbound_refs: [{ kind: 'ASSIGN', qty: 10 }] }],
      [lotId2, { id: lotId2, lot_scheme: 'V2', lot_remaining_qty: 0, quantity: 10, is_open: false, inbound_refs: [{ kind: 'ASSIGN', qty: 10 }] }],
    ]);

    const writes: any[] = [];
    const db = createMockDb({ item: { ...baseItem, lot_assigned_qty: 10 }, lots: lotsMap, keys: new Map() }, writes);
    const body = {
      warehouse_id: 'W1', item_id: 'I1', idem_key: 'idem_1234567890123456',
      lots: [{ lot_number: 'LOT-OPEN', qty: 5 }, { lot_number: 'LOT-CLOSED', qty: 5 }],
    };
    const res = await assignStock(db, actor, body, nowMs);
    expect(res.lots_created).toHaveLength(0);

    const openUpdate = writes.find((w) => w.type === 'update' && w.ref?.id === lotId1);
    expect(openUpdate?.data.lot_remaining_qty).toBe(15);
    expect(openUpdate?.data.quantity).toBe(15);
    expect(openUpdate?.data.inbound_refs).toHaveLength(2);

    const closedUpdate = writes.find((w) => w.type === 'update' && w.ref?.id === lotId2);
    expect(closedUpdate?.data.lot_remaining_qty).toBe(5);
    expect(closedUpdate?.data.is_open).toBe(true);
    expect(closedUpdate?.data.inbound_refs).toHaveLength(2);
  });

  it('3. 자동 번호(빈칸) 두 번 연속 호출 → 서로 다른 LOT 2개 생성', async () => {
    const writes: any[] = [];
    const db = createMockDb({ item: { ...baseItem, lot_assigned_qty: 0 }, lots: new Map(), keys: new Map() }, writes);
    const res1 = await assignStock(db, actor, { warehouse_id: 'W1', item_id: 'I1', idem_key: 'key_1111111111111111', lots: [{ qty: 1 }] }, nowMs);
    const res2 = await assignStock(db, actor, { warehouse_id: 'W1', item_id: 'I1', idem_key: 'key_2222222222222222', lots: [{ qty: 1 }] }, nowMs);
    expect(res1.lots_created[0].lot_id).not.toBe(res2.lots_created[0].lot_id);
    expect(res1.lots_created[0].lot_number).not.toBe(res2.lots_created[0].lot_number);
  });

  it('4. 경계: 합계 = 미지정 재고 OK, +1 시 409 LOT_ASSIGN_REQUIRED', async () => {
    const db1 = createMockDb({ item: { ...baseItem, quantity: 30, lot_assigned_qty: 0 }, lots: new Map(), keys: new Map() });
    await expect(assignStock(db1, actor, { warehouse_id: 'W1', item_id: 'I1', idem_key: 'k1_1234567890123456', lots: [{ qty: 30 }] }, nowMs)).resolves.toBeDefined();

    const db2 = createMockDb({ item: { ...baseItem, quantity: 30, lot_assigned_qty: 0 }, lots: new Map(), keys: new Map() });
    await expect(assignStock(db2, actor, { warehouse_id: 'W1', item_id: 'I1', idem_key: 'k2_1234567890123456', lots: [{ qty: 31 }] }, nowMs)).rejects.toThrow('LOT_ASSIGN_REQUIRED');
  });

  it('5. 소비기한 검증: 지난 날짜 허용, 식품 빈칸 400, 소비기한 다른 같은 번호 400 LOT_EXPIRY_MISMATCH', async () => {
    const dbFood = createMockDb({ item: { ...baseItem, is_food: true }, lots: new Map(), keys: new Map() });
    await expect(assignStock(dbFood, actor, { warehouse_id: 'W1', item_id: 'I1', idem_key: 'k_exp1_1234567890', lots: [{ qty: 5, expiration_date: '2026-09-01' }] }, nowMs)).resolves.toBeDefined();

    await expect(assignStock(dbFood, actor, { warehouse_id: 'W1', item_id: 'I1', idem_key: 'k_exp2_1234567890', lots: [{ qty: 5, expiration_date: '' }] }, nowMs)).rejects.toThrow('FOOD_EXPIRY_REQUIRED');

    const lotId = computeLotDocId('W1', 'I1', 'LOT-EXP-TEST');
    const lotsMap = new Map([[lotId, { id: lotId, lot_scheme: 'V2', expiration_date: '2026-12-31', lot_remaining_qty: 5, is_open: true }]]);
    const dbDiffExp = createMockDb({ item: { ...baseItem }, lots: lotsMap, keys: new Map() });
    await expect(assignStock(dbDiffExp, actor, { warehouse_id: 'W1', item_id: 'I1', idem_key: 'k_exp3_1234567890', lots: [{ lot_number: 'LOT-EXP-TEST', qty: 5, expiration_date: '2027-05-01' }] }, nowMs)).rejects.toThrow('LOT_EXPIRY_MISMATCH');
  });

  it('6. 에러 케이스: 옛 LOT 충돌 409, 비LOT 품목 400, 카운터 불일치 409, 201개 초과 409, 타 회사 404', async () => {
    const lotId = computeLotDocId('W1', 'I1', 'OLD-LOT');
    const lotsMap = new Map([[lotId, { id: lotId, lot_scheme: 'LEGACY', lot_remaining_qty: 5, is_open: true }]]);
    const dbTaken = createMockDb({ item: { ...baseItem }, lots: lotsMap, keys: new Map() });
    await expect(assignStock(dbTaken, actor, { warehouse_id: 'W1', item_id: 'I1', idem_key: 'k_taken_123456789', lots: [{ lot_number: 'OLD-LOT', qty: 5 }] }, nowMs)).rejects.toThrow('LOT_NUMBER_TAKEN');

    const dbNotTracked = createMockDb({ item: { quantity: 100, lot_tracked: false, company_code: 'CC' }, lots: new Map(), keys: new Map() });
    await expect(assignStock(dbNotTracked, actor, { warehouse_id: 'W1', item_id: 'I1', idem_key: 'k_not_12345678901', lots: [{ qty: 5 }] }, nowMs)).rejects.toThrow('LOT_NOT_TRACKED');

    const dbTruncated = createMockDb({ item: { ...baseItem }, lots: new Map(), keys: new Map(), truncated: true });
    await expect(assignStock(dbTruncated, actor, { warehouse_id: 'W1', item_id: 'I1', idem_key: 'k_trunc_123456789', lots: [{ qty: 5 }] }, nowMs)).rejects.toThrow('LOT_OPEN_LIMIT');

    const dbDiffCc = createMockDb({ item: { ...baseItem, company_code: 'OTHER' }, lots: new Map(), keys: new Map() });
    await expect(assignStock(dbDiffCc, actor, { warehouse_id: 'W1', item_id: 'I1', idem_key: 'k_cc_123456789012', lots: [{ qty: 5 }] }, nowMs)).rejects.toThrow('ITEM_NOT_FOUND');
  });

  it('7. 멱등성: 동일 키·동일 본문 replay, 동일 키·다른 본문 409', async () => {
    const writes: any[] = [];
    const keysMap = new Map();
    const db = createMockDb({ item: { ...baseItem }, lots: new Map(), keys: keysMap }, writes);
    const body1 = { warehouse_id: 'W1', item_id: 'I1', idem_key: 'k_idem_1234567890', lots: [{ lot_number: 'L1', qty: 5 }] };
    const res1 = await assignStock(db, actor, body1, nowMs);

    // Save key to store for mock
    const keyWrite = writes.find((w) => w.type === 'set' && w.data.op === 'ASSIGN');
    keysMap.set('k_idem_1234567890', keyWrite.data);

    writes.length = 0;
    const res2 = await assignStock(db, actor, body1, nowMs);
    expect(res2).toEqual(res1);
    expect(writes).toHaveLength(0);

    const bodyDiff = { ...body1, lots: [{ lot_number: 'L1', qty: 10 }] };
    await expect(assignStock(db, actor, bodyDiff, nowMs)).rejects.toThrow('IDEMPOTENCY_CONFLICT');
  });
});
