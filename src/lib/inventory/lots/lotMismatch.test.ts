import { describe, it, expect, vi, beforeEach } from 'vitest';
import { markLotMismatchInTx, withLotMismatchMark } from './lotMismatch';
import { LotGuardError } from './lotGuard';

describe('lotMismatch', () => {
  const cc = 'COMP-1';
  const listId = 'WH-1';
  const itemId = 'ITEM-1';

  let mockItemDoc: any;
  let mockLots: any[];
  let updateFn: any;
  let mockTx: any;
  let mockDb: any;

  beforeEach(() => {
    mockItemDoc = {
      id: itemId,
      quantity: 100,
      lot_assigned_qty: 30,
      lot_counter_mismatch: false,
    };
    mockLots = [
      { id: 'L1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 20 },
    ];
    updateFn = vi.fn();

    mockTx = {
      get: vi.fn(async (target: any) => {
        if (target?.path?.includes('/Items/')) {
          return {
            exists: Boolean(mockItemDoc),
            data: () => mockItemDoc,
            id: itemId,
          };
        }
        return {
          docs: mockLots.map((l) => ({
            id: l.id,
            data: () => l,
          })),
        };
      }),
      update: updateFn,
    };

    mockDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => ({
          collection: (subCol: string) => {
            const query: any = {
              doc: (subId?: string) => ({
                path: `Companies/${docId}/${subCol}/${subId || 'doc'}`,
                collection: (subSubCol: string) => ({
                  doc: (targetId: string) => ({
                    path: `Companies/${docId}/${subCol}/${subId}/${subSubCol}/${targetId}`,
                    id: targetId,
                  }),
                }),
              }),
              limit: () => ({ path: `Companies/${docId}/${subCol}` }),
            };
            query.where = () => query;
            return query;
          },
        }),
      }),
      runTransaction: async (cb: any) => cb(mockTx),
    };
  });

  it('이미 true 면 쓰기 0회', async () => {
    mockItemDoc.lot_counter_mismatch = true;
    const res = await markLotMismatchInTx(mockDb, cc, listId, itemId);
    expect(res).toBe(false);
    expect(updateFn).toHaveBeenCalledTimes(0);
  });

  it('다시 읽었더니 일치하면 쓰기 0회', async () => {
    mockLots = [
      { id: 'L1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 30 },
    ];
    const res = await markLotMismatchInTx(mockDb, cc, listId, itemId);
    expect(res).toBe(false);
    expect(updateFn).toHaveBeenCalledTimes(0);
  });

  it('불일치이면 true 1회 기록', async () => {
    const res = await markLotMismatchInTx(mockDb, cc, listId, itemId);
    expect(res).toBe(true);
    expect(updateFn).toHaveBeenCalledTimes(1);
    expect(updateFn).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ lot_counter_mismatch: true })
    );
  });

  it('래퍼가 LOT_COUNTER_MISMATCH 를 던지면 markLotMismatchInTx 후 같은 오류를 다시 던짐', async () => {
    const mismatchErr = new LotGuardError('LOT_COUNTER_MISMATCH', 409);
    const failFn = vi.fn(async () => {
      throw mismatchErr;
    });

    await expect(
      withLotMismatchMark(failFn, { db: mockDb, cc, listId, itemId })
    ).rejects.toThrow('LOT_COUNTER_MISMATCH');

    expect(updateFn).toHaveBeenCalledTimes(1);
    expect(updateFn).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ lot_counter_mismatch: true })
    );
  });

  it('래퍼가 다른 오류를 던지면 markLotMismatchInTx 를 호출하지 않고 그대로 재throw', async () => {
    const otherErr = new Error('SOME_OTHER_ERROR');
    const failFn = vi.fn(async () => {
      throw otherErr;
    });

    await expect(
      withLotMismatchMark(failFn, { db: mockDb, cc, listId, itemId })
    ).rejects.toThrow('SOME_OTHER_ERROR');

    expect(updateFn).toHaveBeenCalledTimes(0);
  });
});
