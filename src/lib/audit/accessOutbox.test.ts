import { beforeEach, describe, expect, it } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { addAccessOutboxInTx, relayAccessOutboxInTx, relayPendingOutbox } from './accessOutbox';
import { buildApiEvent } from './accessLogEntry';
import { toKstDateString } from '@/lib/kst';

function makeMockDb(initial: Record<string, any> = {}) {
  const store = new Map<string, any>(Object.entries(initial));
  let writeCount = 0;
  let forceOverflow = false;

  const applyTransforms = (prev: any, next: any) => {
    const res = { ...(prev || {}) };
    for (const [k, v] of Object.entries(next)) {
      if (v && typeof v === 'object' && 'operand' in (v as any)) {
        res[k] = (typeof prev?.[k] === 'number' ? prev[k] : 0) + Number((v as any).operand);
      } else if (v && typeof v === 'object' && 'elements' in (v as any)) {
        const arr = Array.isArray(prev?.[k]) ? [...prev[k]] : [];
        for (const el of (v as any).elements) if (!arr.some((x) => JSON.stringify(x) === JSON.stringify(el))) arr.push(el);
        res[k] = arr;
      } else { res[k] = v; }
    }
    return res;
  };

  const doc = (path: string): any => ({
    id: path.split('/').pop()!, path,
    collection: (n: string) => col(`${path}/${n}`),
    get: async () => ({ exists: store.has(path), data: () => structuredClone(store.get(path)) }),
    set: async (d: any, o?: any) => { writeCount++; store.set(path, o?.merge ? applyTransforms(store.get(path), d) : d); },
    delete: async () => { writeCount++; store.delete(path); },
  });

  const col = (path: string, filters: Array<(d: any) => boolean> = [], lim = Infinity): any => ({
    doc: (id?: string) => doc(id ? `${path}/${id}` : `${path}/id_${Math.random().toString(36).slice(2, 9)}`),
    where: (f: string, op: string, v: any) => col(path, [...filters, (d: any) => (op === '==' ? d[f] === v : true)], lim),
    orderBy: () => col(path, filters, lim),
    limit: (n: number) => col(path, filters, n),
    get: async () => {
      const docs = [...store.entries()]
        .filter(([k]) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/'))
        .map(([k, d]) => ({ id: k.split('/').pop()!, data: () => structuredClone(d), ref: doc(k) }))
        .filter((d) => filters.every((fn) => fn(d.data())))
        .slice(0, lim);
      return { empty: docs.length === 0, docs };
    },
  });

  let txLock = Promise.resolve();
  const runTransaction = async (cb: (tx: any) => Promise<any>) => {
    const prevLock = txLock;
    let release: () => void;
    txLock = new Promise((resolve) => { release = resolve; });
    await prevLock;
    try {
      const staged: Array<() => void> = [];
      const tx = createStrictTx({
        get: async (r: any) => r.get(),
        set: (r: any, d: any, o?: any) => staged.push(() => {
          if (forceOverflow && !r.path.includes('_h')) { forceOverflow = false; throw new Error('Document size limit exceeded: 1048576 bytes'); }
          writeCount++;
          store.set(r.path, o?.merge ? applyTransforms(store.get(r.path), d) : d);
        }),
        delete: (r: any) => staged.push(() => { writeCount++; store.delete(r.path); }),
      });
      const result = await cb(tx);
      staged.forEach((f) => f());
      return result;
    } finally { release!(); }
  };
  return { collection: (n: string) => col(n), runTransaction, store, getWriteCount: () => writeCount, setForceOverflow: (v: boolean) => { forceOverflow = v; } };
}

const sampleEv = (t: number) => ({ ...buildApiEvent({ method: 'POST', pathname: '/api/dispatch/accept', ip: '1.1.1.1', gateResult: 'OK' }), t });

describe('accessOutbox (SEC-2 §9)', () => {
  let db: ReturnType<typeof makeMockDb>;
  beforeEach(() => { db = makeMockDb(); });

  it('업무 트랜잭션 throw → outbox 0·업무 쓰기 0', async () => {
    await expect(db.runTransaction(async (tx) => {
      tx.set(db.collection('Companies').doc('c1').collection('Orders').doc('ord_1'), { status: 'DONE' });
      addAccessOutboxInTx(tx, db, 'c1', { uid: 'u1', event: sampleEv(Date.now()) });
      throw new Error('Business error');
    })).rejects.toThrow('Business error');
    expect(db.store.size).toBe(0);
  });

  it('커밋 → outbox 1(day·i)', async () => {
    const t = Date.parse('2026-10-01T10:00:00+09:00');
    let outboxId = '';
    await db.runTransaction(async (tx) => {
      tx.set(db.collection('Companies').doc('c1').collection('Orders').doc('ord_1'), { status: 'DONE' });
      outboxId = addAccessOutboxInTx(tx, db, 'c1', { uid: 'u1', userData: { name: 'Kim' }, event: sampleEv(t), ua: 'Mozilla/5.0' });
    });
    expect(db.store.has('Companies/c1/Orders/ord_1')).toBe(true);
    const obx = db.store.get(`Companies/c1/AccessLogOutbox/${outboxId}`);
    expect(obx?.day).toBe('2026-10-01');
    expect(obx?.event.i).toBe(`obx_${outboxId}`);
    expect(obx?.uid).toBe('u1');
  });

  it('relay 성공 → 버킷 이벤트 1 + outbox 삭제가 같은 트랜잭션', async () => {
    const t = Date.parse('2026-10-01T10:00:00+09:00');
    let outboxId = '';
    await db.runTransaction(async (tx) => {
      outboxId = addAccessOutboxInTx(tx, db, 'c1', { uid: 'u1', event: sampleEv(t) });
    });

    const res = await relayAccessOutboxInTx(db, 'c1', outboxId);
    expect(res.status).toBe('SUCCESS');
    expect(db.store.has(`Companies/c1/AccessLogOutbox/${outboxId}`)).toBe(false);
    const bucket = db.store.get('Companies/c1/AccessLogs/2026-10-01_u1');
    expect(bucket.events).toHaveLength(1);
    expect(bucket.events[0].i).toBe(`obx_${outboxId}`);
    expect(bucket.count).toBe(1);
  });

  it('relay 2개 동시 또는 중복 전달 → 이벤트 1·count+1 한 번', async () => {
    const t = Date.parse('2026-10-01T10:00:00+09:00');
    let outboxId = '';
    await db.runTransaction(async (tx) => {
      outboxId = addAccessOutboxInTx(tx, db, 'c1', { uid: 'u1', event: sampleEv(t) });
    });
    const [r1, r2] = await Promise.all([
      relayAccessOutboxInTx(db, 'c1', outboxId),
      relayAccessOutboxInTx(db, 'c1', outboxId),
    ]);
    expect([r1.status, r2.status].filter((s) => s === 'SUCCESS')).toHaveLength(1);
    const bucket = db.store.get('Companies/c1/AccessLogs/2026-10-01_u1');
    expect(bucket.events).toHaveLength(1);
    expect(bucket.count).toBe(1);
  });

  it('outbox 없음 → 쓰기 0', async () => {
    const beforeCount = db.getWriteCount();
    const res = await relayAccessOutboxInTx(db, 'c1', 'no_such_outbox');
    expect(res.status).toBe('NOT_FOUND');
    expect(db.getWriteCount()).toBe(beforeCount);
  });

  it('같은 i 재기록 → 버킷 이벤트 수 그대로', async () => {
    const t = Date.parse('2026-10-01T10:00:00+09:00');
    const existingEv = { ...sampleEv(t), i: 'obx_dup_1' };
    db.store.set('Companies/c1/AccessLogs/2026-10-01_u1', { uid: 'u1', count: 1, events: [existingEv] });
    db.store.set('Companies/c1/AccessLogOutbox/dup_1', { day: '2026-10-01', uid: 'u1', event: existingEv });
    await relayAccessOutboxInTx(db, 'c1', 'dup_1');
    const bucket = db.store.get('Companies/c1/AccessLogs/2026-10-01_u1');
    expect(bucket.events).toHaveLength(1);
    expect(bucket.count).toBe(1);
  });

  it('봉인된 날 → 오늘 버킷 late_of', async () => {
    const t = Date.parse('2026-10-01T10:00:00+09:00');
    db.store.set('Companies/c1/AccessLogSeals/2026-10-01', { sealed_at: new Date(), digest: 'd1' });
    let outboxId = '';
    await db.runTransaction(async (tx) => {
      outboxId = addAccessOutboxInTx(tx, db, 'c1', { uid: 'u1', event: sampleEv(t) });
    });

    const now = new Date('2026-10-09T14:30:00+09:00');
    const res = await relayAccessOutboxInTx(db, 'c1', outboxId, now);
    expect(res.status).toBe('SUCCESS');
    expect(db.store.has('Companies/c1/AccessLogs/2026-10-01_u1')).toBe(false);
    const todayBucket = db.store.get('Companies/c1/AccessLogs/2026-10-09_u1');
    expect(todayBucket.events[0].late_of).toBe('2026-10-01');
    expect(todayBucket.events[0].orig_t).toBe(t);
    expect(todayBucket.events[0].t).toBe(now.getTime());
  });

  it('버킷 크기 초과 오류면 시간 버킷으로 1회 재시도 (F34)', async () => {
    const t = Date.parse('2026-10-01T10:00:00+09:00');
    let outboxId = '';
    await db.runTransaction(async (tx) => {
      outboxId = addAccessOutboxInTx(tx, db, 'c1', { uid: 'u1', event: sampleEv(t) });
    });
    db.setForceOverflow(true);
    const res = await relayAccessOutboxInTx(db, 'c1', outboxId);
    expect(res.status).toBe('SUCCESS');
    const hourBucket = db.store.get('Companies/c1/AccessLogs/2026-10-01_u1_h10');
    expect(hourBucket).toBeDefined();
    expect(hourBucket.overflow).toBe(true);
    expect(db.store.has(`Companies/c1/AccessLogOutbox/${outboxId}`)).toBe(false);
  });

  it('relayPendingOutbox 로 오래된 순 relay', async () => {
    const t = Date.parse('2026-10-01T10:00:00+09:00');
    await db.runTransaction(async (tx) => {
      addAccessOutboxInTx(tx, db, 'c1', { uid: 'u1', event: sampleEv(t) });
      addAccessOutboxInTx(tx, db, 'c1', { uid: 'u2', event: sampleEv(t + 1000) });
    });
    const relayed = await relayPendingOutbox(db, 'c1', { limit: 10 });
    expect(relayed).toBe(2);
  });
});
