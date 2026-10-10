import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runRecoverStage } from './recoverStage';
import * as parcelResolveModule from '../parcelResolve';

interface MockItem {
  id: string;
  cc: string;
  state: string;
  recover_next_at: number | null | Date;
}

function createFakeDb(initialDocs: MockItem[]) {
  const store = new Map<string, MockItem>(initialDocs.map((d) => [`${d.cc}/${d.id}`, { ...d }]));

  const makeDoc = (key: string) => {
    const [cc, id] = key.split('/');
    const docRef = {
      _key: key,
      id,
      parent: { id: 'WaybillIssues', parent: { id: cc, parent: { id: 'Companies' } } },
      update: async (updates: any) => {
        const cur = store.get(key);
        if (cur) store.set(key, { ...cur, ...updates });
      },
    };
    return { id, ref: docRef, data: () => store.get(key) };
  };

  return {
    store,
    collectionGroup: () => ({
      where: () => ({
        where: (_f2: string, _op2: string, maxVal: number) => ({
          orderBy: () => ({
            limit: (lim: number) => ({
              get: async () => {
                const matched: any[] = [];
                for (const [key, d] of store.entries()) {
                  if (typeof d.recover_next_at !== 'number') continue;
                  if (d.recover_next_at <= maxVal) matched.push(makeDoc(key));
                }
                matched.sort((a, b) => (a.data()?.recover_next_at as number) - (b.data()?.recover_next_at as number));
                return { docs: matched.slice(0, lim) };
              },
            }),
          }),
        }),
      }),
    }),
    runTransaction: (() => {
      let txLock = Promise.resolve();
      return async (cb: any) => {
        const next = txLock.then(async () => {
          const tx = {
            get: async (ref: any) => {
              const d = store.get(ref._key);
              return { exists: !!d, id: ref.id, data: () => (d ? { ...d } : undefined) };
            },
            update: (ref: any, updates: any) => {
              const cur = store.get(ref._key);
              if (cur) store.set(ref._key, { ...cur, ...updates });
            },
          };
          return cb(tx);
        });
        txLock = next.catch(() => {});
        return next;
      };
    })(),
  };
}

describe('recoverStage unit tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('주차 건(null) 25개 + 새 UNKNOWN 1건 -> 첫 실행에서 새 건 처리 (함정 2 방지)', async () => {
    const nowMs = 1000000;
    const initialDocs: MockItem[] = Array.from({ length: 25 }, (_, i) => ({
      id: `PARKED_${i}`,
      cc: `COMP_${i}`,
      state: 'UNKNOWN',
      recover_next_at: null,
    }));
    initialDocs.push({ id: 'NEW_1', cc: 'COMP_TARGET', state: 'UNKNOWN', recover_next_at: nowMs - 5000 });

    const fakeDb = createFakeDb(initialDocs);
    const spy = vi.spyOn(parcelResolveModule, 'resolveIssue').mockResolvedValue({
      status: 200,
      body: { state: 'ISSUED' },
    });

    const res = await runRecoverStage({ db: fakeDb, nowMs, deadlineMs: Date.now() + 10000, budgetMs: 10000 });
    expect(res.processed).toBe(1);
    expect(res.skipped).toBe(0);
    expect(fakeDb.store.get('COMP_TARGET/NEW_1')?.recover_next_at).toBeNull();
    spy.mockRestore();
  });

  it('타입 구분: Date 객체는 쿼리에 안 걸리고 ms 숫자만 처리', async () => {
    const nowMs = 1000000;
    const fakeDb = createFakeDb([
      { id: 'DATE_ITEM', cc: 'C1', state: 'UNKNOWN', recover_next_at: new Date(nowMs - 5000) },
      { id: 'NUM_ITEM', cc: 'C1', state: 'UNKNOWN', recover_next_at: nowMs - 1000 },
    ]);

    const spy = vi.spyOn(parcelResolveModule, 'resolveIssue').mockResolvedValue({
      status: 200,
      body: { state: 'ISSUED' },
    });

    const res = await runRecoverStage({ db: fakeDb, nowMs, deadlineMs: Date.now() + 10000, budgetMs: 10000 });
    expect(res.processed).toBe(1);
    expect(fakeDb.store.get('C1/DATE_ITEM')?.recover_next_at).toBeInstanceOf(Date);
    expect(fakeDb.store.get('C1/NUM_ITEM')?.recover_next_at).toBeNull();
    spy.mockRestore();
  });

  it('리스 경합: 두 실행이 같은 건에 경합 시 resolveIssue는 1회만 호출', async () => {
    const nowMs = 1000000;
    const fakeDb = createFakeDb([{ id: 'CONCURRENT', cc: 'C1', state: 'UNKNOWN', recover_next_at: nowMs - 1000 }]);

    const spy = vi.spyOn(parcelResolveModule, 'resolveIssue').mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return { status: 200, body: { state: 'ISSUED' } };
    });

    const [res1, res2] = await Promise.all([
      runRecoverStage({ db: fakeDb, nowMs, deadlineMs: Date.now() + 10000, budgetMs: 10000 }),
      runRecoverStage({ db: fakeDb, nowMs, deadlineMs: Date.now() + 10000, budgetMs: 10000 }),
    ]);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(res1.processed + res2.processed).toBe(1);
    expect(res1.skipped + res2.skipped).toBe(1);
    spy.mockRestore();
  });

  it('ORPHAN 건은 resolveIssue 호출 0회 및 +1시간 주차', async () => {
    const nowMs = 1000000;
    const fakeDb = createFakeDb([{ id: 'ORPHAN_1', cc: 'C1', state: 'ORPHAN', recover_next_at: nowMs - 500 }]);

    const spy = vi.spyOn(parcelResolveModule, 'resolveIssue');
    const res = await runRecoverStage({ db: fakeDb, nowMs, deadlineMs: Date.now() + 10000, budgetMs: 10000 });

    expect(res.processed).toBe(1);
    expect(spy).toHaveBeenCalledTimes(0);
    expect(fakeDb.store.get('C1/ORPHAN_1')?.recover_next_at).toBe(nowMs + 3600000);
    spy.mockRestore();
  });

  it('결과별 recover_next_at: 종결(null), manual_required(null), 업체꺼짐(+1시간), 불명(+10분)', async () => {
    const nowMs = 1000000;
    const fakeDb = createFakeDb([
      { id: 'T_DONE', cc: 'C1', state: 'UNKNOWN', recover_next_at: nowMs - 4000 },
      { id: 'T_MANUAL', cc: 'C1', state: 'UNKNOWN', recover_next_at: nowMs - 3000 },
      { id: 'T_OFF', cc: 'C1', state: 'UNKNOWN', recover_next_at: nowMs - 2000 },
      { id: 'T_UNKNOWN', cc: 'C1', state: 'UNKNOWN', recover_next_at: nowMs - 1000 },
    ]);

    const spy = vi.spyOn(parcelResolveModule, 'resolveIssue').mockImplementation(async (_db, _actor, target) => {
      if (target.issueId === 'T_DONE') return { status: 200, body: { state: 'ISSUED' } };
      if (target.issueId === 'T_MANUAL') return { status: 200, body: { state: 'UNKNOWN', manual_required: true } };
      if (target.issueId === 'T_OFF') return { status: 200, body: { code: 'PARCEL_PROVIDER_OFF' } };
      return { status: 200, body: { state: 'CANCEL_PENDING' } };
    });

    await runRecoverStage({ db: fakeDb, nowMs, deadlineMs: Date.now() + 10000, budgetMs: 10000 });

    expect(fakeDb.store.get('C1/T_DONE')?.recover_next_at).toBeNull();
    expect(fakeDb.store.get('C1/T_MANUAL')?.recover_next_at).toBeNull();
    expect(fakeDb.store.get('C1/T_OFF')?.recover_next_at).toBe(nowMs + 3600000);
    expect(fakeDb.store.get('C1/T_UNKNOWN')?.recover_next_at).toBe(nowMs + 600000);
    spy.mockRestore();
  });

  it('withItemTimeout 초과 건은 다음 실행으로', async () => {
    const nowMs = 1000000;
    const fakeDb = createFakeDb([{ id: 'STUCK_1', cc: 'C1', state: 'UNKNOWN', recover_next_at: nowMs - 1000 }]);

    const spy = vi.spyOn(parcelResolveModule, 'resolveIssue').mockImplementation(async () => {
      return new Promise((r) => setTimeout(r, 100));
    });

    const res = await runRecoverStage({
      db: fakeDb,
      nowMs,
      deadlineMs: Date.now() - 10,
      budgetMs: 10,
    });

    expect(res.processed).toBe(0);
    expect(res.skipped).toBe(1);
    expect(fakeDb.store.get('C1/STUCK_1')?.recover_next_at).toBe(nowMs);
    spy.mockRestore();
  });
});
