import { describe, it, expect } from 'vitest';
import { runCleanupStage } from './cleanupStage';
import type { StageContext } from './stageTypes';

interface MockIssue {
  id: string;
  recipient: any;
  recipient_purge_at: number | null;
}

interface MockIdemLog {
  id: string;
  expires_at: number | Date;
}

function createCleanupFakeDb(initialIssues: MockIssue[], initialLogs: MockIdemLog[]) {
  const issues = new Map<string, MockIssue>(initialIssues.map((d) => [d.id, { ...d }]));
  const logs = new Map<string, MockIdemLog>(initialLogs.map((d) => [d.id, { ...d }]));

  return {
    issues,
    logs,
    batch: () => {
      const ops: Array<() => void> = [];
      return {
        update: (ref: any, data: any) => {
          ops.push(() => {
            if (ref._type === 'issue') {
              const cur = issues.get(ref.id);
              if (cur) issues.set(ref.id, { ...cur, ...data });
            }
          });
        },
        delete: (ref: any) => {
          ops.push(() => {
            if (ref._type === 'log') {
              logs.delete(ref.id);
            }
          });
        },
        commit: async () => {
          ops.forEach((op) => op());
        },
      };
    },
    collectionGroup: (name: string) => ({
      where: (field: string, _op: string, val: any) => ({
        limit: (lim: number) => ({
          get: async () => {
            if (name === 'WaybillIssues') {
              const matched: any[] = [];
              for (const [id, d] of issues.entries()) {
                if (typeof d.recipient_purge_at === 'number' && d.recipient_purge_at <= val) {
                  matched.push({
                    id,
                    ref: { id, _type: 'issue' },
                    data: () => d,
                  });
                }
              }
              return { docs: matched.slice(0, lim) };
            }
            if (name === 'System_Idempotency_Logs') {
              const matched: any[] = [];
              for (const [id, d] of logs.entries()) {
                if (typeof val === 'number') {
                  if (typeof d.expires_at === 'number' && d.expires_at <= val) {
                    matched.push({ id, ref: { id, _type: 'log' }, data: () => d });
                  }
                } else if (val instanceof Date) {
                  if (d.expires_at instanceof Date && d.expires_at.getTime() <= val.getTime()) {
                    matched.push({ id, ref: { id, _type: 'log' }, data: () => d });
                  }
                }
              }
              return { docs: matched.slice(0, lim) };
            }
            return { docs: [] };
          },
        }),
        count: () => ({
          get: async () => ({ data: () => ({ count: 0 }) }),
        }),
      }),
    }),
    collection: () => ({
      doc: () => ({
        get: async () => ({ exists: false, data: () => ({}) }),
      }),
    }),
    runTransaction: async (cb: any) => cb({ get: async () => ({ exists: false }), set: () => {} }),
  };
}

describe('cleanupStage unit tests', () => {
  const nowMs = 1760000000000;
  const baseCtx = (db: any): StageContext => ({
    db,
    nowMs,
    deadlineMs: nowMs + 4000,
    budgetMs: 4000,
  });

  it('수령인 정리 후 recipient null·recipient_purge_at null', async () => {
    const fakeDb = createCleanupFakeDb(
      [
        { id: 'iss-1', recipient: { name: '홍길동', phone: '010-1111' }, recipient_purge_at: nowMs - 100 },
        { id: 'iss-2', recipient: { name: '이순신', phone: '010-2222' }, recipient_purge_at: nowMs },
        { id: 'iss-3', recipient: { name: '강감찬', phone: '010-3333' }, recipient_purge_at: nowMs + 10000 },
      ],
      []
    );

    const res = await runCleanupStage(baseCtx(fakeDb));
    expect(res.ok).toBe(true);
    expect(res.processed).toBe(2);

    expect(fakeDb.issues.get('iss-1')?.recipient).toBeNull();
    expect(fakeDb.issues.get('iss-1')?.recipient_purge_at).toBeNull();
    expect(fakeDb.issues.get('iss-2')?.recipient).toBeNull();
    expect(fakeDb.issues.get('iss-2')?.recipient_purge_at).toBeNull();
    expect(fakeDb.issues.get('iss-3')?.recipient).not.toBeNull();
  });

  it('숫자 expires_at 60건 + Date expires_at 60건 → 한 번에 100건 삭제, 두 번째 호출에 20건 (타입 섞임 회귀)', async () => {
    const logs: MockIdemLog[] = [
      ...Array.from({ length: 60 }, (_, i) => ({ id: `num-${i}`, expires_at: nowMs - 500 })),
      ...Array.from({ length: 60 }, (_, i) => ({ id: `date-${i}`, expires_at: new Date(nowMs - 500) })),
    ];
    const fakeDb = createCleanupFakeDb([], logs);

    // 1회차: 100건 삭제 (숫자 60 + Date 40)
    const res1 = await runCleanupStage(baseCtx(fakeDb));
    expect(res1.processed).toBe(100);
    expect(fakeDb.logs.size).toBe(20);

    // 2회차: 나머지 Date 20건 삭제
    const res2 = await runCleanupStage(baseCtx(fakeDb));
    expect(res2.processed).toBe(20);
    expect(fakeDb.logs.size).toBe(0);
  });

  it('§11-1 550행: 만료 250건 → 3회 호출에 모두 삭제', async () => {
    const logs: MockIdemLog[] = Array.from({ length: 250 }, (_, i) => ({
      id: `exp-${i}`,
      expires_at: nowMs - 1000,
    }));
    const fakeDb = createCleanupFakeDb([], logs);

    const r1 = await runCleanupStage(baseCtx(fakeDb));
    expect(r1.processed).toBe(100);
    expect(fakeDb.logs.size).toBe(150);

    const r2 = await runCleanupStage(baseCtx(fakeDb));
    expect(r2.processed).toBe(100);
    expect(fakeDb.logs.size).toBe(50);

    const r3 = await runCleanupStage(baseCtx(fakeDb));
    expect(r3.processed).toBe(50);
    expect(fakeDb.logs.size).toBe(0);
  });

  it('미만료 0건 삭제', async () => {
    const logs: MockIdemLog[] = [
      { id: 'future-num', expires_at: nowMs + 10000 },
      { id: 'future-date', expires_at: new Date(nowMs + 10000) },
    ];
    const fakeDb = createCleanupFakeDb([], logs);

    const res = await runCleanupStage(baseCtx(fakeDb));
    expect(res.processed).toBe(0);
    expect(fakeDb.logs.size).toBe(2);
  });
});
