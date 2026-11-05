import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

interface MockDoc {
  id: string;
  data: () => Record<string, unknown>;
}

const committedEntries = new Map<string, Record<string, unknown>>();
const committedWormLogs = new Map<string, Record<string, unknown>>();
let committedWormHead: Record<string, unknown> | null = null;
let txLock = Promise.resolve();

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(async () => ({
    status: 200,
    uid: 'admin_1',
    userData: { company_code: 'COMP_CONCURRENCY', role: 'admin' },
  })),
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: vi.fn(async () => true),
}));

vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: vi.fn(async () => undefined),
  AccountingMonthLockedError: class extends Error {},
}));

vi.mock('@/lib/firebaseAdmin', () => {
  const mockDb = {
    collection: vi.fn((colName: string) => ({
      doc: vi.fn((docId?: string) => ({
        id: docId || 'mock-id',
        collection: vi.fn((subColName: string) => {
          if (subColName === 'JournalEntries') {
            return {
              doc: vi.fn((id?: string) => {
                const actualId = id || `entry_${Date.now()}_${Math.random()}`;
                return { id: actualId, _type: 'JournalEntries' };
              }),
              where: vi.fn(() => ({ _query: 'JournalEntries_OPENING' })),
            };
          }
          if (subColName === 'WORM_Chain') {
            return {
              doc: vi.fn(() => ({ id: 'head', _type: 'WORM_Chain_head' })),
            };
          }
          return {
            doc: vi.fn(() => {
              const actualId = `worm_${Date.now()}_${Math.random()}`;
              return { id: actualId, _type: 'WORM_Audit_Logs' };
            }),
            orderBy: vi.fn(() => ({ limit: vi.fn(() => ({ _query: 'WORM_LAST' })) })),
          };
        }),
      })),
    })),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      // Simulate serializable transaction lock
      const prevLock = txLock;
      let releaseLock: () => void = () => {};
      txLock = new Promise<void>((resolve) => { releaseLock = resolve; });
      await prevLock;

      try {
        let hasWritten = false;
        const pendingWrites: Array<() => void> = [];

        const tx = {
          get: vi.fn(async (target: any) => {
            if (hasWritten) {
              throw new Error('Firestore transactions require all reads before writes.');
            }
            if (target && target._query === 'JournalEntries_OPENING') {
              const docs: MockDoc[] = Array.from(committedEntries.entries()).map(([id, data]) => ({
                id,
                data: () => data,
              }));
              return { forEach: (fn: (doc: MockDoc) => void) => docs.forEach(fn) };
            }
            if (target && target._type === 'WORM_Chain_head') {
              return {
                exists: committedWormHead !== null,
                data: () => committedWormHead || {},
              };
            }
            if (target && target._query === 'WORM_LAST') {
              return { empty: true, docs: [] };
            }
            return { exists: false, data: () => ({}) };
          }),
          set: vi.fn((ref: any, data: any) => {
            hasWritten = true;
            pendingWrites.push(() => {
              if (ref._type === 'JournalEntries') {
                committedEntries.set(ref.id, data);
              } else if (ref._type === 'WORM_Audit_Logs') {
                committedWormLogs.set(ref.id, data);
              } else if (ref._type === 'WORM_Chain_head') {
                committedWormHead = data;
              }
            });
          }),
        };

        const result = await cb(tx);
        // On success, commit pending writes atomically
        for (const write of pendingWrites) {
          write();
        }
        return result;
      } finally {
        releaseLock();
      }
    }),
  };
  return { adminDb: mockDb, db: mockDb };
});

import { POST } from './route';

describe('POST /api/finance/opening-balance - 동시성 및 WORM 원자성 검증', () => {
  beforeEach(() => {
    committedEntries.clear();
    committedWormLogs.clear();
    committedWormHead = null;
    txLock = Promise.resolve();
  });

  const makeReq = () =>
    new NextRequest('http://localhost/api/finance/opening-balance', {
      method: 'POST',
      body: JSON.stringify({
        base_date: '2025-12-31',
        lines: [
          { account_code: '101', debit: 1000000, credit: 0 },
          { account_code: '251', debit: 0, credit: 400000 },
        ],
        acknowledgeBalancingTo375: true,
        expectedBalancingAmount: 600000,
        expectedBalancingSide: 'credit',
      }),
    });

  it('동시 2건 요청 시 1건만 전표 등록 및 WORM 기록되고 두 번째는 409 OPENING_EXISTS 로 거절', async () => {
    const [res1, res2] = await Promise.all([POST(makeReq()), POST(makeReq())]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const successRes = res1.status === 200 ? res1 : res2;
    const failRes = res1.status === 409 ? res1 : res2;

    const successBody = await successRes.json();
    expect(successBody.success).toBe(true);

    const failBody = await failRes.json();
    expect(failBody.code).toBe('OPENING_EXISTS');

    // 검증: 전표 1건, WORM 로그 1건만 생성됨
    expect(committedEntries.size).toBe(1);
    expect(committedWormLogs.size).toBe(1);
    expect(committedWormHead).not.toBeNull();
  });
});
