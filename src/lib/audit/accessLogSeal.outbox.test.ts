import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FieldPath } from 'firebase-admin/firestore';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

const worm = vi.hoisted(() => ({ logWORMEvent: vi.fn() }));
vi.mock('@/lib/audit/wormLogger', async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, logWORMEvent: worm.logWORMEvent };
});

import { digestDay, sealDay, sealDayCommitInTx, verifyDay } from './accessLogSeal';
import { addAccessOutboxInTx, relayAccessOutboxInTx } from './accessOutbox';
import { buildApiEvent } from './accessLogEntry';

function makeMockDb(initial: Record<string, any> = {}) {
  const store = new Map<string, any>(Object.entries(initial));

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
    set: async (d: any, o?: any) => { store.set(path, o?.merge ? applyTransforms(store.get(path), d) : d); },
    delete: async () => { store.delete(path); },
    create: async (d: any) => {
      if (store.has(path)) throw new Error('ALREADY_EXISTS');
      store.set(path, d);
    },
  });

  const col = (path: string, filters: Array<(id: string, d: any) => boolean> = [], lim = Infinity): any => ({
    doc: (id?: string) => doc(id ? `${path}/${id}` : `${path}/id_${Math.random().toString(36).slice(2, 9)}`),
    where: (f: any, op: string, v: any) => {
      const isId = f === FieldPath.documentId() || f?.isEqual?.(FieldPath.documentId());
      const filterFn = (id: string, d: any) => {
        const val = isId ? id : d?.[f];
        if (op === '==') return val === v;
        if (op === '>=') return val >= v;
        if (op === '<') return val < v;
        return true;
      };
      return col(path, [...filters, filterFn], lim);
    },
    orderBy: () => col(path, filters, lim),
    limit: (n: number) => col(path, filters, n),
    get: async () => {
      const docs = [...store.entries()]
        .filter(([k]) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/'))
        .map(([k, d]) => ({ id: k.split('/').pop()!, data: () => structuredClone(d), ref: doc(k) }))
        .filter((d) => filters.every((fn) => fn(d.id, d.data())))
        .slice(0, lim);
      return { empty: docs.length === 0, docs };
    },
  });

  const runTransaction = async (cb: (tx: any) => Promise<any>) => {
    const staged: Array<() => void> = [];
    const tx = createStrictTx({
      get: async (r: any) => r.get(),
      set: (r: any, d: any, o?: any) => staged.push(() => store.set(r.path, o?.merge ? applyTransforms(store.get(r.path), d) : d)),
      delete: (r: any) => staged.push(() => store.delete(r.path)),
      create: (r: any, d: any) => staged.push(() => {
        if (store.has(r.path)) throw new Error('ALREADY_EXISTS');
        store.set(r.path, d);
      }),
    });
    const result = await cb(tx);
    staged.forEach((f) => f());
    return result;
  };

  return { collection: (n: string) => col(n), runTransaction, store };
}

const sampleEv = (t: number) => ({ ...buildApiEvent({ method: 'POST', pathname: '/api/dispatch/accept', ip: '1.1.1.1', gateResult: 'OK' }), t });

describe('accessLogSeal with outbox (SEC-2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    worm.logWORMEvent.mockResolvedValue({ logId: 'w1', wormHash: 'hash1' });
  });

  it('그 날 outbox 1건 → 봉인 생성 0·WORM 0, 다음 실행에서 0건 → 생성', async () => {
    const day = '2026-10-01';
    const t = Date.parse(`${day}T10:00:00+09:00`);
    const db = makeMockDb({
      [`Companies/c1/AccessLogs/${day}_u1`]: { uid: 'u1', events: [sampleEv(t)] },
      [`Companies/c1/AccessLogOutbox/obx_1`]: { day, uid: 'u1', event: sampleEv(t) },
    });

    const res1 = await sealDay(db as any, 'c1', day);
    expect(res1.skipped).toBe('OUTBOX_PENDING');
    expect(worm.logWORMEvent).not.toHaveBeenCalled();
    expect(db.store.has(`Companies/c1/AccessLogSeals/${day}`)).toBe(false);

    db.store.delete('Companies/c1/AccessLogOutbox/obx_1');
    const res2 = await sealDay(db as any, 'c1', day);
    expect(res2.skipped).toBeUndefined();
    expect(res2.digest).toBeDefined();
    expect(worm.logWORMEvent).toHaveBeenCalledTimes(1);
    expect(db.store.has(`Companies/c1/AccessLogSeals/${day}`)).toBe(true);
    expect(await verifyDay(db as any, 'c1', day)).toBe('OK');
  });

  it('봉인과 relay 경쟁 — Relay 우선 실행 후 봉인: 그 날 버킷 반영 후 봉인 OK', async () => {
    const day = '2026-10-02';
    const t = Date.parse(`${day}T11:00:00+09:00`);
    const db = makeMockDb();
    let outboxId = '';
    await db.runTransaction(async (tx) => {
      outboxId = addAccessOutboxInTx(tx, db, 'c1', { uid: 'u1', event: sampleEv(t) });
    });

    const relayRes = await relayAccessOutboxInTx(db, 'c1', outboxId);
    expect(relayRes.status).toBe('SUCCESS');
    const sealRes = await sealDay(db as any, 'c1', day);
    expect(sealRes.skipped).toBeUndefined();
    expect(await verifyDay(db as any, 'c1', day)).toBe('OK');
  });

  it('봉인과 relay 경쟁 — 봉인 완료 후 Relay 실행: 봉인된 날 버킷 변경 0, 오늘 버킷 late_of 기록', async () => {
    const day = '2026-10-03';
    const t = Date.parse(`${day}T12:00:00+09:00`);
    const db = makeMockDb({
      [`Companies/c1/AccessLogs/${day}_u1`]: { uid: 'u1', count: 1, events: [sampleEv(t)] },
    });

    const sealRes = await sealDay(db as any, 'c1', day);
    expect(sealRes.skipped).toBeUndefined();
    expect(await verifyDay(db as any, 'c1', day)).toBe('OK');
    const sealedBucketBefore = JSON.stringify(db.store.get(`Companies/c1/AccessLogs/${day}_u1`));

    let lateOutboxId = '';
    await db.runTransaction(async (tx) => {
      lateOutboxId = addAccessOutboxInTx(tx, db, 'c1', { uid: 'u1', event: sampleEv(t) });
    });

    const now = new Date('2026-10-09T15:00:00+09:00');
    const relayRes = await relayAccessOutboxInTx(db, 'c1', lateOutboxId, now);
    expect(relayRes.status).toBe('SUCCESS');

    const sealedBucketAfter = JSON.stringify(db.store.get(`Companies/c1/AccessLogs/${day}_u1`));
    expect(sealedBucketAfter).toBe(sealedBucketBefore);
    expect(await verifyDay(db as any, 'c1', day)).toBe('OK');

    const todayBucket = db.store.get('Companies/c1/AccessLogs/2026-10-09_u1');
    expect(todayBucket).toBeDefined();
    expect(todayBucket.events[0].late_of).toBe(day);
  });

  it('sealDayCommitInTx: digest 불일치 시 CHANGED, outbox 존재 시 OUTBOX_PENDING', async () => {
    const day = '2026-10-04';
    const db = makeMockDb();
    const dummyDigest = { digest: 'd1', docs: 1, events: 1, bytes: 10 };

    db.store.set(`Companies/c1/AccessLogOutbox/obx_1`, { day });
    const res1 = await sealDayCommitInTx(db as any, 'c1', day, dummyDigest);
    expect(res1.skipped).toBe('OUTBOX_PENDING');

    db.store.delete(`Companies/c1/AccessLogOutbox/obx_1`);
    const res2 = await sealDayCommitInTx(db as any, 'c1', day, dummyDigest);
    expect(res2.skipped).toBe('CHANGED');

    const emptyDigest = digestDay([]);
    const res3 = await sealDayCommitInTx(db as any, 'c1', day, emptyDigest, 'w_log');
    expect(res3.skipped).toBeUndefined();
    expect(db.store.has(`Companies/c1/AccessLogSeals/${day}`)).toBe(true);
  });
});
