import { describe, it, expect, vi } from 'vitest';
import {
  checkParcelBacklog,
  TRACKING_BACKLOG_THRESHOLD,
  PURGE_BACKLOG_THRESHOLD,
} from './parcelBacklog';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';

interface MockStore {
  shipmentCount: number;
  purgeCount: number;
  metrics: Record<string, any>;
}

function createBacklogFakeDb(initialStore: MockStore) {
  const store = { ...initialStore, metrics: { ...initialStore.metrics } };
  const writes: any[] = [];

  const db = {
    store,
    writes,
    collectionGroup: (name: string) => ({
      where: () => ({
        count: () => ({
          get: async () => ({
            data: () => ({
              count: name === 'Shipments' ? store.shipmentCount : store.purgeCount,
            }),
          }),
        }),
      }),
    }),
    collection: (collName: string) => ({
      doc: (docId: string) => {
        const key = `${collName}/${docId}`;
        const ref = { _key: key, id: docId };
        return {
          ...ref,
          get: async () => ({
            exists: key in store.metrics,
            data: () => store.metrics[key],
          }),
        };
      },
    }),
    runTransaction: async (cb: (tx: any) => Promise<any>) => {
      const underlyingTx = {
        get: async (ref: any) => {
          const exists = ref._key in store.metrics;
          return {
            exists,
            data: () => (exists ? { ...store.metrics[ref._key] } : undefined),
          };
        },
        set: (ref: any, data: any) => {
          store.metrics[ref._key] = { ...(store.metrics[ref._key] || {}), ...data };
          writes.push({ type: 'set', ref: ref._key, data });
        },
      };
      const strictTx = new StrictTransaction(underlyingTx);
      return cb(strictTx);
    },
  };

  return db;
}

describe('parcelBacklog unit tests', () => {
  const baseTime = Date.parse('2026-10-10T10:00:00.000Z');

  it('101 → 기록·경보 1회, 같은 날 두 번째 → 0회, 다음 KST 날 → 1회', async () => {
    const fakeDb = createBacklogFakeDb({
      shipmentCount: 101,
      purgeCount: 0,
      metrics: {},
    });
    const sendAlert = vi.fn().mockResolvedValue(undefined);

    const res1 = await checkParcelBacklog(fakeDb, baseTime, { sendAlert });
    expect(res1.alerted).toBe(true);
    expect(sendAlert).toHaveBeenCalledTimes(1);
    expect(fakeDb.store.metrics['AdminMetrics/parcel_tracking']?.tracking_backlog).toBe(101);
    expect(fakeDb.store.metrics['AdminMetrics/parcel_tracking']?.alerted_kst_date).toBe('2026-10-10');

    // 같은 날 두 번째 호출 -> 0회
    const res2 = await checkParcelBacklog(fakeDb, baseTime + 3600000, { sendAlert });
    expect(res2.alerted).toBe(false);
    expect(sendAlert).toHaveBeenCalledTimes(1);

    // 다음 KST 날 -> 1회
    const nextDayTime = baseTime + 24 * 60 * 60 * 1000;
    const res3 = await checkParcelBacklog(fakeDb, nextDayTime, { sendAlert });
    expect(res3.alerted).toBe(true);
    expect(sendAlert).toHaveBeenCalledTimes(2);
    expect(fakeDb.store.metrics['AdminMetrics/parcel_tracking']?.alerted_kst_date).toBe('2026-10-11');
  });

  it('100 → 0회(경계) 및 기준 이하 쓰기 0', async () => {
    const fakeDb = createBacklogFakeDb({
      shipmentCount: TRACKING_BACKLOG_THRESHOLD,
      purgeCount: PURGE_BACKLOG_THRESHOLD,
      metrics: {},
    });
    const sendAlert = vi.fn().mockResolvedValue(undefined);

    const res = await checkParcelBacklog(fakeDb, baseTime, { sendAlert });
    expect(res.alerted).toBe(false);
    expect(sendAlert).toHaveBeenCalledTimes(0);
    expect(fakeDb.writes.length).toBe(0);
  });

  it('수령인 501 → 1회 경보', async () => {
    const fakeDb = createBacklogFakeDb({
      shipmentCount: 0,
      purgeCount: 501,
      metrics: {},
    });
    const sendAlert = vi.fn().mockResolvedValue(undefined);

    const res = await checkParcelBacklog(fakeDb, baseTime, { sendAlert });
    expect(res.alerted).toBe(true);
    expect(sendAlert).toHaveBeenCalledTimes(1);
    expect(fakeDb.store.metrics['AdminMetrics/parcel_tracking']?.purge_backlog).toBe(501);
  });

  it('경보 문구에 수령인·운송장 번호 없음 (오직 적체 숫자만)', async () => {
    const fakeDb = createBacklogFakeDb({
      shipmentCount: 150,
      purgeCount: 600,
      metrics: {},
    });
    const sendAlert = vi.fn().mockResolvedValue(undefined);

    await checkParcelBacklog(fakeDb, baseTime, { sendAlert });
    expect(sendAlert).toHaveBeenCalledTimes(1);
    const msg = sendAlert.mock.calls[0][0];

    expect(msg).toContain('150');
    expect(msg).toContain('600');
    expect(msg).not.toMatch(/[0-9]{10,13}/); // 운송장 번호 없음
    expect(msg).not.toMatch(/홍길동|수령인|주소|전화번호/);
  });
});
