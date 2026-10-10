import { describe, it, expect, vi } from 'vitest';
import { createLotReadDb } from './lotReadTestDb';
import { readClientMovements, readLotExpiries } from './lotReadClient';

describe('lotReadClient', () => {
  it('쿼리 모양(calls 로 client_id ==·at >=·at <·orderBy at desc 단언)', async () => {
    const calls: Array<{ type: string; args: any[] }> = [];
    const mockQuery: any = {
      where: (f: string, op: string, v: any) => {
        calls.push({ type: 'where', args: [f, op, v] });
        return mockQuery;
      },
      orderBy: (f: string, dir: string) => {
        calls.push({ type: 'orderBy', args: [f, dir] });
        return mockQuery;
      },
      limit: (n: number) => {
        calls.push({ type: 'limit', args: [n] });
        return mockQuery;
      },
      get: async () => ({ docs: [] }),
    };

    const mockDb: any = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => mockQuery),
        })),
      })),
    };

    const fromMs = 1700000000000;
    const toEndMs = 1700086400000;
    await readClientMovements(mockDb, 'CC', 'CLIENT_123', fromMs, toEndMs);

    expect(calls).toEqual([
      { type: 'where', args: ['client_id', '==', 'CLIENT_123'] },
      { type: 'where', args: ['at', '>=', new Date(fromMs)] },
      { type: 'where', args: ['at', '<', new Date(toEndMs)] },
      { type: 'orderBy', args: ['at', 'desc'] },
      { type: 'limit', args: [501] },
    ]);
  });

  it('기간 경계 — at = fromMs(포함)·fromMs−1(제외)·toEndMs−1(포함)·toEndMs(제외)', async () => {
    const fromMs = 1700000000000;
    const toEndMs = 1700086400000;

    const testDb = createLotReadDb({
      'Companies/CC/LotMovements/M_FROM': { client_id: 'C1', at: new Date(fromMs) },
      'Companies/CC/LotMovements/M_BEFORE': { client_id: 'C1', at: new Date(fromMs - 1) },
      'Companies/CC/LotMovements/M_LAST': { client_id: 'C1', at: new Date(toEndMs - 1) },
      'Companies/CC/LotMovements/M_END': { client_id: 'C1', at: new Date(toEndMs) },
    });

    const res = await readClientMovements(testDb.db, 'CC', 'C1', fromMs, toEndMs);
    const ids = res.docs.map((d) => d.id);
    expect(ids).toContain('M_FROM');
    expect(ids).toContain('M_LAST');
    expect(ids).not.toContain('M_BEFORE');
    expect(ids).not.toContain('M_END');
    expect(ids).toEqual(['M_LAST', 'M_FROM']);
  });

  it('500·501건 -> truncated false/true', async () => {
    const seed500: Record<string, any> = {};
    for (let i = 1; i <= 500; i++) {
      seed500[`Companies/CC/LotMovements/M_${String(i).padStart(3, '0')}`] = {
        client_id: 'C1',
        at: new Date(1700000000000 + i * 1000),
      };
    }
    const db500 = createLotReadDb(seed500);
    const res500 = await readClientMovements(db500.db, 'CC', 'C1', 1700000000000, 1800000000000);
    expect(res500.docs).toHaveLength(500);
    expect(res500.truncated).toBe(false);

    seed500['Companies/CC/LotMovements/M_501'] = {
      client_id: 'C1',
      at: new Date(1700000000000 + 501 * 1000),
    };
    const db501 = createLotReadDb(seed500);
    const res501 = await readClientMovements(db501.db, 'CC', 'C1', 1700000000000, 1800000000000);
    expect(res501.docs).toHaveLength(500);
    expect(res501.truncated).toBe(true);
  });

  it('readLotExpiries 100개·101개·250개(getAll 호출 1·2·3회)·중복 ID 제거·없는 문서 null', async () => {
    const seed: Record<string, any> = {
      'Companies/CC/InventoryLots/LOT_VALID': { expiration_date: '2027-01-01' },
      'Companies/CC/InventoryLots/LOT_NO_EXP': { lot_number: 'LN' },
    };
    for (let i = 1; i <= 250; i++) {
      seed[`Companies/CC/InventoryLots/LOT_${i}`] = { expiration_date: `2027-01-${(i % 28) + 1}` };
    }

    const testDb = createLotReadDb(seed);
    const origGetAll = testDb.db.getAll;
    const getAllSpy = vi.fn((...args: any[]) => origGetAll(...args));
    testDb.db.getAll = getAllSpy;

    // 100개 -> 1회
    getAllSpy.mockClear();
    const ids100 = Array.from({ length: 100 }, (_, i) => `LOT_${i + 1}`);
    const res100 = await readLotExpiries(testDb.db, 'CC', ids100);
    expect(getAllSpy).toHaveBeenCalledTimes(1);
    expect(res100.size).toBe(100);

    // 101개 -> 2회
    getAllSpy.mockClear();
    const ids101 = Array.from({ length: 101 }, (_, i) => `LOT_${i + 1}`);
    const res101 = await readLotExpiries(testDb.db, 'CC', ids101);
    expect(getAllSpy).toHaveBeenCalledTimes(2);
    expect(res101.size).toBe(101);

    // 250개 -> 3회
    getAllSpy.mockClear();
    const ids250 = Array.from({ length: 250 }, (_, i) => `LOT_${i + 1}`);
    const res250 = await readLotExpiries(testDb.db, 'CC', ids250);
    expect(getAllSpy).toHaveBeenCalledTimes(3);
    expect(res250.size).toBe(250);

    // 중복 ID 제거 및 없는 문서 / 만료일 없는 문서 null
    getAllSpy.mockClear();
    const mixedIds = ['LOT_VALID', 'LOT_VALID', 'LOT_NO_EXP', 'LOT_NON_EXIST'];
    const resMixed = await readLotExpiries(testDb.db, 'CC', mixedIds);
    expect(getAllSpy).toHaveBeenCalledTimes(1);
    expect(resMixed.get('LOT_VALID')).toBe('2027-01-01');
    expect(resMixed.get('LOT_NO_EXP')).toBeNull();
    expect(resMixed.get('LOT_NON_EXIST')).toBeNull();
  });
});
