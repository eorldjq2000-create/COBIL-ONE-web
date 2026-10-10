import { describe, it, expect, vi } from 'vitest';
import { readLotGuardCtxInTx } from './lotGuardCtx';

describe('readLotGuardCtxInTx', () => {
  const cc = 'COMP_TEST';
  const listId = 'WH_01';
  const itemId = 'ITEM_01';

  it('① 쿼리에 등호 4개(warehouse_id, inventory_item_id, lot_scheme V2, is_open true)와 limit 201 이 순서대로 걸리는지', async () => {
    const whereCalls: any[] = [];
    let limitCall: any = null;

    const queryMock: any = {
      where: vi.fn((field: string, op: string, val: any) => {
        whereCalls.push([field, op, val]);
        return queryMock;
      }),
      limit: vi.fn((n: number) => {
        limitCall = n;
        return queryMock;
      }),
    };

    const db = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue(queryMock),
        }),
      }),
    };

    const tx = {
      get: vi.fn().mockResolvedValue({ docs: [] }),
    };

    await readLotGuardCtxInTx(tx, db, cc, listId, itemId);

    expect(whereCalls).toEqual([
      ['warehouse_id', '==', listId],
      ['inventory_item_id', '==', itemId],
      ['lot_scheme', '==', 'V2'],
      ['is_open', '==', true],
    ]);
    expect(limitCall).toBe(201);
    expect(tx.get).toHaveBeenCalledWith(queryMock);
  });

  it('② 닫힌 V2 300개 + 열린 V2 3개가 저장된 상황(쿼리 조건 적용 목)에서 truncated false·lots 3개', async () => {
    const allLots: any[] = [];
    for (let i = 0; i < 300; i++) {
      allLots.push({
        id: `closed-${i}`,
        warehouse_id: listId,
        inventory_item_id: itemId,
        lot_scheme: 'V2',
        is_open: false,
        lot_remaining_qty: 0,
      });
    }
    for (let i = 0; i < 3; i++) {
      allLots.push({
        id: `open-${i}`,
        warehouse_id: listId,
        inventory_item_id: itemId,
        lot_scheme: 'V2',
        is_open: true,
        lot_remaining_qty: 10,
      });
    }

    const filters: Array<{ field: string; op: string; val: any }> = [];
    let limitNum = 201;

    const queryMock: any = {
      where: vi.fn((field: string, op: string, val: any) => {
        filters.push({ field, op, val });
        return queryMock;
      }),
      limit: vi.fn((n: number) => {
        limitNum = n;
        return queryMock;
      }),
    };

    const db = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue(queryMock),
        }),
      }),
    };

    const tx = {
      get: vi.fn().mockImplementation(async () => {
        let filtered = [...allLots];
        for (const f of filters) {
          filtered = filtered.filter((doc) => doc[f.field] === f.val);
        }
        const limited = filtered.slice(0, limitNum);
        return {
          docs: limited.map((doc) => ({
            id: doc.id,
            data: () => doc,
          })),
        };
      }),
    };

    const result = await readLotGuardCtxInTx(tx, db, cc, listId, itemId);

    expect(result.truncated).toBe(false);
    expect(result.lots).toHaveLength(3);
    expect(result.lots.map((l: any) => l.id)).toEqual(['open-0', 'open-1', 'open-2']);
  });

  it('③ 열린 V2 201개면 truncated true', async () => {
    const openLots: any[] = [];
    for (let i = 0; i < 201; i++) {
      openLots.push({
        id: `open-${i}`,
        warehouse_id: listId,
        inventory_item_id: itemId,
        lot_scheme: 'V2',
        is_open: true,
        lot_remaining_qty: 5,
      });
    }

    const queryMock: any = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
    };

    const db = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue(queryMock),
        }),
      }),
    };

    const tx = {
      get: vi.fn().mockResolvedValue({
        docs: openLots.map((doc) => ({
          id: doc.id,
          data: () => doc,
        })),
      }),
    };

    const result = await readLotGuardCtxInTx(tx, db, cc, listId, itemId);

    expect(result.truncated).toBe(true);
    expect(result.lots).toHaveLength(200);
    expect(result.lots[0].id).toBe('open-0');
  });

  it('④ 목이 where 를 무시해도 메모리 필터로 열린 V2 만(이중 안전)', async () => {
    const rawDocsData = [
      { id: 'v2-open-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10 },
      { id: 'v2-closed-1', lot_scheme: 'V2', is_open: false, lot_remaining_qty: 0 },
      { id: 'v2-open-2', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 5 },
      { id: 'v2-closed-2', lot_scheme: 'V2', is_open: false, lot_remaining_qty: 0 },
      { id: 'legacy-1', lot_number: 'LEGACY-LOT-1', lot_remaining_qty: 20 },
    ];

    const queryMock: any = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
    };

    const db = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue(queryMock),
        }),
      }),
    };

    const tx = {
      get: vi.fn().mockResolvedValue({
        docs: rawDocsData.map((doc) => ({
          id: doc.id,
          data: () => doc,
        })),
      }),
    };

    const result = await readLotGuardCtxInTx(tx, db, cc, listId, itemId);

    expect(result.lots.some((l: any) => l.id === 'v2-closed-1')).toBe(false);
    expect(result.lots.some((l: any) => l.id === 'v2-closed-2')).toBe(false);
    expect(result.lots.some((l: any) => l.id === 'v2-open-1')).toBe(true);
    expect(result.lots.some((l: any) => l.id === 'v2-open-2')).toBe(true);
    expect(result.lots.some((l: any) => l.id === 'legacy-1')).toBe(true);
  });
});
