import { describe, it, expect } from 'vitest';
import { createDispatchFakeDb } from './dispatchFakeDb';

describe('createDispatchFakeDb', () => {
  it('동시 호출 직렬화 — 두 번째 트랜잭션이 첫 번째 트랜잭션의 커밋 결과를 읽는다', async () => {
    const db = createDispatchFakeDb({
      'Companies/c1/Counters/cnt': { val: 1 },
    });
    const docRef = db.collection('Companies').doc('c1').collection('Counters').doc('cnt');

    const t1 = db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      const cur = snap.data().val;
      await new Promise((resolve) => setTimeout(resolve, 30));
      tx.set(docRef, { val: cur + 10 });
    });

    const t2 = db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      const cur = snap.data().val;
      tx.set(docRef, { val: cur + 100 });
    });

    await Promise.all([t1, t2]);
    const finalSnap = await docRef.get();
    expect(finalSnap.data().val).toBe(111);
    expect(db.writes.length).toBe(2);
  });

  it('트랜잭션 내부에서 예외를 던지면 모든 쓰기가 롤백되고 writes에 남지 않는다', async () => {
    const db = createDispatchFakeDb({
      'Companies/c1/Items/i1': { name: 'Item 1' },
    });
    const docRef = db.collection('Companies').doc('c1').collection('Items').doc('i1');

    await expect(
      db.runTransaction(async (tx) => {
        const snap = await tx.get(docRef);
        expect(snap.exists).toBe(true);
        tx.set(docRef, { name: 'Changed' });
        throw new Error('ROLLBACK_TEST');
      })
    ).rejects.toThrow('ROLLBACK_TEST');

    const snapAfter = await docRef.get();
    expect(snapAfter.data().name).toBe('Item 1');
    expect(db.writes.length).toBe(0);
  });

  it('읽기 뒤 쓰기 뒤 읽기 시도 시 StrictTransaction에 의해 오류가 발생한다', async () => {
    const db = createDispatchFakeDb({
      'Col/doc1': { v: 1 },
      'Col/doc2': { v: 2 },
    });
    const ref1 = db.collection('Col').doc('doc1');
    const ref2 = db.collection('Col').doc('doc2');

    await expect(
      db.runTransaction(async (tx) => {
        await tx.get(ref1);
        tx.set(ref1, { v: 10 });
        await tx.get(ref2);
      })
    ).rejects.toThrow('reads before writes');
  });

  it('create 시 이미 존재하는 문서면 code 6 오류가 발생한다', async () => {
    const db = createDispatchFakeDb({
      'Col/doc1': { v: 1 },
    });
    const ref1 = db.collection('Col').doc('doc1');

    await expect(
      db.runTransaction(async (tx) => {
        tx.create(ref1, { v: 2 });
      })
    ).rejects.toMatchObject({ code: 6 });
  });

  it('update 시 존재하지 않는 문서면 code 5 오류가 발생한다', async () => {
    const db = createDispatchFakeDb({});
    const ref1 = db.collection('Col').doc('nonexistent');

    await expect(
      db.runTransaction(async (tx) => {
        tx.update(ref1, { v: 2 });
      })
    ).rejects.toMatchObject({ code: 5 });
  });

  it('undefined 값을 쓰려고 하면 assertNoUndefined에 의해 거부된다', async () => {
    const db = createDispatchFakeDb({});
    const ref = db.collection('Col').doc('doc1');

    await expect(
      db.runTransaction(async (tx) => {
        tx.set(ref, { bad: undefined });
      })
    ).rejects.toThrow('Cannot write undefined to Firestore');
  });

  it('delete 호출 시 문서가 정상 삭제된다', async () => {
    const db = createDispatchFakeDb({
      'Col/doc1': { v: 1 },
    });
    const ref = db.collection('Col').doc('doc1');

    await db.runTransaction(async (tx) => {
      tx.delete(ref);
    });

    const snap = await ref.get();
    expect(snap.exists).toBe(false);
    expect(snap.data()).toBeUndefined();
    expect(db.writes.some((w) => w.type === 'delete' && w.path === 'Col/doc1')).toBe(true);
  });

  it('자동 발급 ID가 중복되지 않는다', () => {
    const db = createDispatchFakeDb({});
    const col = db.collection('Test');
    const ref1 = col.doc();
    const ref2 = col.doc();
    expect(ref1.id).not.toBe(ref2.id);
    expect(ref1.id.startsWith('auto_')).toBe(true);
  });

  it('읽은 문서 객체를 변조해도 저장소는 불변이다 (structuredClone)', async () => {
    const db = createDispatchFakeDb({
      'Col/doc1': { nested: { val: 42 } },
    });
    const ref = db.collection('Col').doc('doc1');
    const snap1 = await ref.get();
    const data1 = snap1.data();
    data1.nested.val = 999;

    const snap2 = await ref.get();
    expect(snap2.data().nested.val).toBe(42);
  });
});
