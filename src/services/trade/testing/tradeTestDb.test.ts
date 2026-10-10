import { describe, it, expect } from 'vitest';
import { makeTradeTestDb } from './tradeTestDb';

describe('tradeTestDb (makeTradeTestDb)', () => {
  it('allows read followed by write in a transaction', async () => {
    const { db, seed, read, writes } = makeTradeTestDb();
    seed('Companies/c1/TradeDocuments/d1', { count: 1 });

    await db.runTransaction(async (t: any) => {
      const ref = db.doc('Companies/c1/TradeDocuments/d1');
      const snap = await t.get(ref);
      expect(snap.data().count).toBe(1);
      t.update(ref, { count: snap.data().count + 1 });
    });

    expect(read('Companies/c1/TradeDocuments/d1').count).toBe(2);
    expect(writes).toEqual(['update:Companies/c1/TradeDocuments/d1']);
  });

  it('throws an error on read after write', async () => {
    const { db, seed } = makeTradeTestDb();
    seed('Companies/c1/TradeDocuments/d1', { count: 1 });

    await expect(
      db.runTransaction(async (t: any) => {
        const ref = db.doc('Companies/c1/TradeDocuments/d1');
        t.update(ref, { count: 2 });
        await t.get(ref);
      })
    ).rejects.toThrow();
  });

  it('throws an error when updating a non-existent document', async () => {
    const { db } = makeTradeTestDb();

    await expect(
      db.runTransaction(async (t: any) => {
        const ref = db.doc('Companies/c1/TradeDocuments/non_existent');
        t.update(ref, { count: 1 });
      })
    ).rejects.toThrow(/Document not found/);
  });

  it('throws an error when writing undefined value', async () => {
    const { db, seed } = makeTradeTestDb();
    seed('Companies/c1/TradeDocuments/d1', { count: 1 });

    await expect(
      db.runTransaction(async (t: any) => {
        const ref = db.doc('Companies/c1/TradeDocuments/d1');
        t.update(ref, { count: undefined });
      })
    ).rejects.toThrow(/undefined/);
  });

  it('deletes document, makes read return null, and records delete in writes', async () => {
    const { db, seed, read, writes } = makeTradeTestDb();
    seed('Companies/c1/TradeDocuments/d1', { count: 1 });

    await db.runTransaction(async (t: any) => {
      const ref = db.doc('Companies/c1/TradeDocuments/d1');
      t.delete(ref);
    });

    expect(read('Companies/c1/TradeDocuments/d1')).toBeNull();
    expect(writes).toEqual(['delete:Companies/c1/TradeDocuments/d1']);
  });

  it('runs beforeNextTx hook exactly once before next transaction starts', async () => {
    const { db, seed, read, beforeNextTx } = makeTradeTestDb();
    seed('Companies/c1/TradeDocuments/d1', { step: 0 });

    let hookRan = 0;
    beforeNextTx(() => {
      hookRan += 1;
      seed('Companies/c1/TradeDocuments/d1', { step: 1 });
    });

    await db.runTransaction(async (t: any) => {
      const snap = await t.get(db.doc('Companies/c1/TradeDocuments/d1'));
      expect(snap.data().step).toBe(1);
    });

    await db.runTransaction(async (t: any) => {
      const snap = await t.get(db.doc('Companies/c1/TradeDocuments/d1'));
      expect(snap.data().step).toBe(1);
    });

    expect(hookRan).toBe(1);
  });

  it('executes concurrent transactions serially so the second sees writes from the first', async () => {
    const { db, seed, read, writes } = makeTradeTestDb();
    seed('Companies/c1/TradeDocuments/d1', { balance: 100 });

    const p1 = db.runTransaction(async (t: any) => {
      const ref = db.doc('Companies/c1/TradeDocuments/d1');
      const snap = await t.get(ref);
      t.update(ref, { balance: snap.data().balance + 50 });
    });

    const p2 = db.runTransaction(async (t: any) => {
      const ref = db.doc('Companies/c1/TradeDocuments/d1');
      const snap = await t.get(ref);
      t.update(ref, { balance: snap.data().balance + 25 });
    });

    await Promise.all([p1, p2]);

    expect(read('Companies/c1/TradeDocuments/d1').balance).toBe(175);
    expect(writes).toEqual([
      'update:Companies/c1/TradeDocuments/d1',
      'update:Companies/c1/TradeDocuments/d1',
    ]);
  });

  it('does not leave seed writes in writes array', () => {
    const { seed, writes } = makeTradeTestDb();
    seed('Companies/c1/TradeDocuments/d1', { initial: true });
    seed('Companies/c1/TradeDocuments/d2', { initial: true });

    expect(writes.length).toBe(0);
  });
});
