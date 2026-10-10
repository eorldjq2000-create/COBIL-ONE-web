import { describe, it, expect } from 'vitest';
import { createFreightFakeDb } from './freightFakeDb';

describe('freightFakeDb', () => {
  it('handles where filters (==, >=, <), orderBy, limit, and direct children isolation', async () => {
    const db = createFreightFakeDb({
      'Companies/c1/Costs/doc1': { settle_month: '2026-10', amount: 100, date: '2026-10-05' },
      'Companies/c1/Costs/doc2': { settle_month: '2026-10', amount: 200, date: '2026-10-10' },
      'Companies/c1/Costs/doc3': { settle_month: '2026-10', amount: 300, date: '2026-10-15' },
      'Companies/c1/Costs/doc4': { settle_month: '2026-09', amount: 400, date: '2026-09-30' },
      'Companies/c1/Costs/doc1/Sub/subDoc': { settle_month: '2026-10', amount: 500 },
      'Companies/c2/Costs/docOther': { settle_month: '2026-10', amount: 999 },
    });

    const col = db.collection('Companies').doc('c1').collection('Costs');

    // Filter == and orderBy desc
    const resEq = await col
      .where('settle_month', '==', '2026-10')
      .orderBy('amount', 'desc')
      .get();
    expect(resEq.size).toBe(3);
    expect(resEq.docs.map((d: any) => d.id)).toEqual(['doc3', 'doc2', 'doc1']);

    // Filter >= and <
    const resRange = await col
      .where('date', '>=', '2026-10-05')
      .where('date', '<', '2026-10-15')
      .orderBy('date', 'asc')
      .get();
    expect(resRange.size).toBe(2);
    expect(resRange.docs.map((d: any) => d.id)).toEqual(['doc1', 'doc2']);

    // Limit
    const resLimit = await col.orderBy('amount', 'asc').limit(2).get();
    expect(resLimit.size).toBe(2);
    expect(resLimit.docs.map((d: any) => d.id)).toEqual(['doc1', 'doc2']);
  });

  it('supports queries inside transactions', async () => {
    const db = createFreightFakeDb({
      'Companies/c1/Items/i1': { num: 10 },
      'Companies/c1/Items/i2': { num: 20 },
    });

    const res = await db.runTransaction(async (tx) => {
      const q = db.collection('Companies').doc('c1').collection('Items').where('num', '>=', 15);
      const snap = await tx.get(q);
      expect(snap.size).toBe(1);
      expect(snap.docs[0].id).toBe('i2');

      const ref = db.collection('Companies').doc('c1').collection('Items').doc('i3');
      tx.create(ref, { num: 30 });
      return snap.size;
    });

    expect(res).toBe(1);
    expect(db.store.get('Companies/c1/Items/i3')).toEqual({ num: 30 });
  });

  it('enforces reads before writes error on query inside transaction', async () => {
    const db = createFreightFakeDb({
      'Companies/c1/Items/i1': { num: 10 },
    });

    await expect(
      db.runTransaction(async (tx) => {
        const ref = db.collection('Companies').doc('c1').collection('Items').doc('i2');
        tx.create(ref, { num: 20 });

        // Query read AFTER write must fail
        const q = db.collection('Companies').doc('c1').collection('Items');
        await tx.get(q);
      })
    ).rejects.toThrow('reads before writes');
  });

  it('enforces strict transaction and database mutations (undefined write, missing update, existing create)', async () => {
    const db = createFreightFakeDb({
      'Companies/c1/Docs/existing': { title: 'old' },
    });

    // undefined write error
    await expect(
      db.collection('Companies').doc('c1').collection('Docs').doc('u1').set({ a: undefined })
    ).rejects.toThrow();

    // update non-existent document
    await expect(
      db.collection('Companies').doc('c1').collection('Docs').doc('nonexistent').update({ title: 'new' })
    ).rejects.toThrow();

    // create already existing document
    await expect(
      db.collection('Companies').doc('c1').collection('Docs').doc('existing').create({ title: 'dup' })
    ).rejects.toThrow();
  });
});
