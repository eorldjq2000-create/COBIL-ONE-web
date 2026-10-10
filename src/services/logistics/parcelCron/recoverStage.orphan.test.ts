import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runRecoverStage } from './recoverStage';
import * as parcelResolveModule from '../parcelResolve';
import * as parcelCronAlertsModule from './parcelCronAlerts';

interface MockItem {
  id: string;
  cc: string;
  state: string;
  recover_next_at: number | null;
  manual_alert_sent_at?: number | null;
  tracking_number?: string;
}

function createFakeDb(initialDocs: MockItem[], onWhereIn?: (field: string, op: string, states: string[]) => void) {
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
      where: (f1: string, op1: string, v1: any) => {
        if (onWhereIn && op1 === 'in') {
          onWhereIn(f1, op1, v1);
        }
        return {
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
        };
      },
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

describe('recoverStage orphan tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('ORPHAN 이 ① 복구 단계 대상에서 빠짐(쿼리 in 목록 단언)', async () => {
    let capturedStates: string[] = [];
    const nowMs = 1000000;
    const fakeDb = createFakeDb(
      [{ id: 'ISS1', cc: 'C1', state: 'PENDING', recover_next_at: nowMs - 100 }],
      (_field, _op, states) => {
        capturedStates = states;
      }
    );

    const resolveSpy = vi.spyOn(parcelResolveModule, 'resolveIssue').mockResolvedValue({
      status: 200,
      body: { state: 'ISSUED' },
    });

    await runRecoverStage({ db: fakeDb, nowMs, deadlineMs: Date.now() + 10000, budgetMs: 10000 });

    expect(capturedStates).toEqual(['PENDING', 'UNKNOWN', 'CANCEL_PENDING']);
    expect(capturedStates.includes('ORPHAN')).toBe(false);
    resolveSpy.mockRestore();
  });

  it('manual_required 주차 -> 알림 1회, 두 번째 주차 시 0회', async () => {
    const nowMs = 1000000;
    const fakeDb = createFakeDb([
      {
        id: 'MANUAL_1',
        cc: 'C1',
        state: 'UNKNOWN',
        recover_next_at: nowMs - 500,
        tracking_number: '12345678',
      },
    ]);

    const resolveSpy = vi.spyOn(parcelResolveModule, 'resolveIssue').mockResolvedValue({
      status: 200,
      body: { state: 'UNKNOWN', manual_required: true },
    });

    const alertSpy = vi.spyOn(parcelCronAlertsModule, 'notifyManualRequired').mockResolvedValue();

    // 첫 번째 실행: 알림 1회 발송 및 manual_alert_sent_at 기록
    const res1 = await runRecoverStage({ db: fakeDb, nowMs, deadlineMs: Date.now() + 10000, budgetMs: 10000 });
    expect(res1.processed).toBe(1);
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith('C1', 'MANUAL_1', '12345678');

    const docAfter1 = fakeDb.store.get('C1/MANUAL_1');
    expect(docAfter1?.recover_next_at).toBeNull();
    expect(docAfter1?.manual_alert_sent_at).toBe(nowMs);

    // 다시 recover_next_at을 설정하여 두 번째 실행 시뮬레이션
    fakeDb.store.set('C1/MANUAL_1', { ...docAfter1!, recover_next_at: nowMs + 1000 });
    const res2 = await runRecoverStage({ db: fakeDb, nowMs: nowMs + 2000, deadlineMs: Date.now() + 10000, budgetMs: 10000 });
    expect(res2.processed).toBe(1);

    // 이미 manual_alert_sent_at이 있으므로 추가 알림 0회 (누적 1회 유지)
    expect(alertSpy).toHaveBeenCalledTimes(1);

    resolveSpy.mockRestore();
    alertSpy.mockRestore();
  });
});
