import { describe, it, expect, vi } from 'vitest';
import { checkRateLimitStrict, LUA_STRICT_RATE_LIMIT } from './rateLimitStrict';
import { getBucketInfo } from './rateLimitFirestore';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

function createMockFirestore(initialData = new Map<string, any>()) {
  const store = new Map<string, any>(initialData);
  let capturedTx: any = null;
  return {
    _store: store,
    getCapturedTx: () => capturedTx,
    collection: (col: string) => ({
      doc: (id: string) => ({
        path: `${col}/${id}`,
        get: async () => ({ exists: store.has(`${col}/${id}`), data: () => store.get(`${col}/${id}`) || {} }),
        set: async (data: any) => { store.set(`${col}/${id}`, data); },
      }),
    }),
    runTransaction: async (cb: any) => {
      capturedTx = createStrictTx({
        get: async (ref: any) => ({ exists: store.has(ref.path), data: () => store.get(ref.path) || {} }),
        set: (ref: any, data: any) => { store.set(ref.path, data); },
      });
      return cb(capturedTx);
    },
  };
}

describe('rateLimitStrict', () => {
  it('Upstash 환경 없음 -> Firestore 판정 (허용 및 거부)', async () => {
    const db = createMockFirestore();
    const keys = [{ key: 'k1', limit: 2, windowSec: 60 }];
    expect((await checkRateLimitStrict(keys, { redis: null, db, nowMs: 1000000, jitter: 0 })).allowed).toBe(true);
    expect((await checkRateLimitStrict(keys, { redis: null, db, nowMs: 1000000, jitter: 0 })).allowed).toBe(true);
    const res = await checkRateLimitStrict(keys, { redis: null, db, nowMs: 1000000, jitter: 0 });
    expect(res.allowed).toBe(false);
    expect(res.code).toBe('RATE_LIMITED');
  });

  it('Redis 예외 -> 대체로 판정 (Firestore 폴백)', async () => {
    const db = createMockFirestore();
    const redis = { eval: vi.fn().mockRejectedValue(new Error('Connection lost')) };
    const res = await checkRateLimitStrict([{ key: 'k_fb', limit: 5, windowSec: 60 }], { redis, db, nowMs: 1000000, jitter: 0 });
    expect(res.allowed).toBe(true);
    expect(redis.eval).toHaveBeenCalledTimes(1);
  });

  it('키 3개 중 마지막만 한도 -> 거부 + 세 버킷 count 그대로 (쓰기 0)', async () => {
    const store = new Map<string, any>();
    const nowMs = 1000000;
    const [b1, b2, b3] = ['k1', 'k2', 'k3'].map((k) => getBucketInfo(k, 60, nowMs));
    store.set(`RateLimitBuckets/${b1.docId}`, { count: 1 });
    store.set(`RateLimitBuckets/${b2.docId}`, { count: 2 });
    store.set(`RateLimitBuckets/${b3.docId}`, { count: 5 }); // limit 5 reached

    const db = createMockFirestore(store);
    const keys = [{ key: 'k1', limit: 5, windowSec: 60 }, { key: 'k2', limit: 5, windowSec: 60 }, { key: 'k3', limit: 5, windowSec: 60 }];
    const res = await checkRateLimitStrict(keys, { redis: null, db, nowMs, jitter: 0 });

    expect(res.allowed).toBe(false);
    expect(res.code).toBe('RATE_LIMITED');
    expect(store.get(`RateLimitBuckets/${b1.docId}`).count).toBe(1);
    expect(store.get(`RateLimitBuckets/${b2.docId}`).count).toBe(2);
    expect(store.get(`RateLimitBuckets/${b3.docId}`).count).toBe(5);
    expect(db.getCapturedTx().getWrites().length).toBe(0);
  });

  it('전부 여유 -> 세 버킷 +1, 트랜잭션 1회 안에서 읽기 3 쓰기 3 (엄격 tx 목)', async () => {
    const db = createMockFirestore();
    const keys = [{ key: 'k1', limit: 5, windowSec: 60 }, { key: 'k2', limit: 5, windowSec: 60 }, { key: 'k3', limit: 5, windowSec: 60 }];
    const res = await checkRateLimitStrict(keys, { redis: null, db, nowMs: 1000000, jitter: 0 });
    expect(res.allowed).toBe(true);
    expect(db.getCapturedTx().getWrites().length).toBe(3);
    expect(db.getCapturedTx().getHasWritten()).toBe(true);
  });

  it('Upstash 경로 eval 1회 및 limit 호출 0', async () => {
    const mockRedis = { eval: vi.fn().mockResolvedValue(1) };
    const keys = [{ key: 'k1', limit: 10, windowSec: 60 }, { key: 'k2', limit: 20, windowSec: 60 }];
    const res = await checkRateLimitStrict(keys, { redis: mockRedis });
    expect(res.allowed).toBe(true);
    expect(mockRedis.eval).toHaveBeenCalledTimes(1);
    expect(mockRedis.eval).toHaveBeenCalledWith(LUA_STRICT_RATE_LIMIT, ['k1', 'k2'], [10, 20, 60000, 60000]);
    expect((mockRedis as any).limit).toBeUndefined();
  });

  it('회사 샤드 합 = 한도 -> 거부 및 묶음 쓰기 0', async () => {
    const mockShardsDb = {
      collection: () => ({ doc: () => ({}) }),
      runTransaction: vi.fn(),
      getAll: async () => [{ exists: true, data: () => ({ count: 5 }) }, { exists: true, data: () => ({ count: 5 }) }, ...Array.from({ length: 8 }, () => ({ exists: false }))],
    };
    const res = await checkRateLimitStrict([{ key: 'k', limit: 10, windowSec: 60 }], {
      redis: null, db: mockShardsDb, companyDayKey: { cc: 'C', dayKst: '2026-10-09', limit: 10 }, nowMs: 1000000, jitter: 0,
    });
    expect(res.allowed).toBe(false);
    expect(res.code).toBe('RATE_LIMITED');
    expect(mockShardsDb.runTransaction).not.toHaveBeenCalled();
  });

  it('샤드 합 < 한도 -> 묶음 통과 뒤 increment 1회', async () => {
    const db = createMockFirestore();
    let shardIncr = false;
    const compositeDb = {
      collection: (col: string) => ({
        doc: (id: string) => ({
          path: `${col}/${id}`,
          get: async () => ({ exists: false, data: () => ({}) }),
          set: async () => { if (id.includes('_s')) shardIncr = true; },
        }),
      }),
      runTransaction: db.runTransaction,
      getAll: async () => Array.from({ length: 10 }, () => ({ exists: false })),
    };
    const res = await checkRateLimitStrict([{ key: 'k', limit: 10, windowSec: 60 }], {
      redis: null, db: compositeDb, companyDayKey: { cc: 'C', dayKst: '2026-10-09', limit: 10 }, nowMs: 1000000, jitter: 0,
    });
    expect(res.allowed).toBe(true);
    expect(shardIncr).toBe(true);
  });

  it('대체 트랜잭션 끝내 실패 -> BUSY 및 키 소모 0', async () => {
    const failingDb = {
      collection: () => ({ doc: () => ({ get: async () => ({ exists: false }) }) }),
      runTransaction: async () => {
        const err: any = new Error('10 ABORTED: Transaction contention exhausted');
        err.code = 10;
        throw err;
      },
    };
    const res = await checkRateLimitStrict([{ key: 'k', limit: 5, windowSec: 60 }], {
      redis: null,
      db: failingDb,
      nowMs: 1000000,
      jitter: 0,
    });
    expect(res.allowed).toBe(false);
    expect(res.code).toBe('RATE_LIMIT_BUSY');
    expect(res.retryAfterSec).toBe(2);
  });

  it('대체 트랜잭션 일반 에러(권한 등) -> 예외 그대로 throw (BUSY 로 삼키지 않음)', async () => {
    const errorDb = {
      collection: () => ({ doc: () => ({}) }),
      runTransaction: async () => {
        const err: any = new Error('7 PERMISSION_DENIED: Access denied');
        err.code = 7;
        throw err;
      },
    };
    await expect(
      checkRateLimitStrict([{ key: 'k', limit: 5, windowSec: 60 }], {
        redis: null,
        db: errorDb,
        nowMs: 1000000,
        jitter: 0,
      })
    ).rejects.toThrow('7 PERMISSION_DENIED');
  });

  it('창 경계: 끝 1ms 전 같은 문서, 후 새 문서', () => {
    const b1 = getBucketInfo('boundary', 60, 60000 + 60000 - 1);
    const b2 = getBucketInfo('boundary', 60, 60000);
    const b3 = getBucketInfo('boundary', 60, 120000);
    expect(b1.docId).toBe(b2.docId);
    expect(b3.docId).not.toBe(b2.docId);
  });

  it('IP null 이면 IP 키 호출 0 (키 목록에 IP 키 제외)', async () => {
    const db = createMockFirestore();
    const res = await checkRateLimitStrict([{ key: 'drv:link:123', limit: 20, windowSec: 600 }], {
      redis: null,
      db,
      nowMs: 1000000,
      jitter: 0,
    });
    expect(res.allowed).toBe(true);
    expect(db.getCapturedTx().getWrites().length).toBe(1);
  });
});
