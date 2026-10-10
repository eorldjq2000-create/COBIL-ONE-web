import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runTrackingStage } from './trackingStage';
import { nextTrackingAt } from '@/lib/logistics/waybill/trackingSchedule';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import type { StageContext } from './stageTypes';

interface MockShipment {
  id: string;
  cc: string;
  tracking_next_at: number | null;
  tracking_fail_count?: number;
  status?: string;
  waybills?: any[];
}

function createTrackingFakeDb(
  initialShipments: MockShipment[],
  globalApisConfig: Record<string, any> = { tracking_enabled: true, tracking_api_key: 'key' }
) {
  const store = new Map<string, any>();
  for (const s of initialShipments) store.set(`Companies/${s.cc}/Shipments/${s.id}`, { ...s });
  store.set('system_config/global_apis', { ...globalApisConfig });
  const writes: any[] = [];

  const getDoc = (path: string): any => ({
    _key: path,
    get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
    collection: (sub: string) => ({ doc: (docId: string) => getDoc(`${path}/${sub}/${docId}`) }),
  });

  let txLock = Promise.resolve();
  const db: any = {
    store,
    writes,
    collectionGroup: () => ({
      where: () => ({
        orderBy: () => ({
          limit: (lim: number) => ({
            get: async () => {
              const matched: any[] = [];
              for (const [key, d] of store.entries()) {
                if (key.includes('/Shipments/')) {
                  const p = key.split('/');
                  const ref = { _key: key, id: p[3], parent: { id: p[2], parent: { id: p[1], parent: { id: p[0] } } } };
                  matched.push({ id: d.id, ref, data: () => d });
                }
              }
              return { docs: matched.slice(0, lim) };
            },
          }),
        }),
      }),
    }),
    collection: (col: string) => ({ doc: (id: string) => getDoc(`${col}/${id}`) }),
    runTransaction: (cb: (tx: any) => Promise<any>) => {
      const next = txLock.then(() => {
        const underlyingTx = {
          get: async (ref: any) => ({ exists: store.has(ref._key), id: ref.id, data: () => store.get(ref._key) }),
          update: (ref: any, u: any) => {
            store.set(ref._key, { ...(store.get(ref._key) || {}), ...u });
            writes.push({ type: 'update', ref: ref._key, updates: u });
          },
          set: (ref: any, data: any, opts?: any) => {
            store.set(ref._key, { ...(opts?.merge ? store.get(ref._key) || {} : {}), ...data });
            writes.push({ type: 'set', ref: ref._key, data });
          },
        };
        return cb(new StrictTransaction(underlyingTx));
      });
      txLock = next.catch(() => {});
      return next;
    },
  };
  return db;
}

const makeCtx = (db: any, nowMs: number, remainMs = 10000): StageContext => ({
  db,
  nowMs,
  deadlineMs: Date.now() + remainMs,
  budgetMs: remainMs,
});

describe('trackingStage unit tests', () => {
  const baseNow = 1760000000000;
  beforeEach(() => { vi.clearAllMocks(); });

  it('정상 → merge 1회·fail_count 0', async () => {
    const fakeDb = createTrackingFakeDb([{
      id: 'ship-1', cc: 'CC1', tracking_next_at: baseNow - 100, tracking_fail_count: 2, status: 'ISSUED',
      waybills: [{ carrier_code: '04', tracking_number: '12345678', status: 'REGISTERED' }],
    }]);
    const mockAdapter = { mode: 'api' as const, track: vi.fn().mockResolvedValue({ status: 'IN_TRANSIT', status_text: '배송중' }) };
    const res = await runTrackingStage(makeCtx(fakeDb, baseNow), { adapter: mockAdapter });

    expect(res.ok).toBe(true);
    expect(res.processed).toBe(1);
    expect(mockAdapter.track).toHaveBeenCalledTimes(1);
    const updated = fakeDb.store.get('Companies/CC1/Shipments/ship-1');
    expect(updated.tracking_fail_count).toBe(0);
    expect(updated.waybills[0].status).toBe('IN_TRANSIT');
  });

  it('전부 실패 1·2·3회째 → +1시간', async () => {
    const mockAdapter = { mode: 'api' as const, track: vi.fn().mockResolvedValue({ status: 'UNKNOWN' }) };
    for (const failCount of [0, 1, 2]) {
      const fakeDb = createTrackingFakeDb([{
        id: 'ship-fail', cc: 'CC1', tracking_next_at: baseNow - 100, tracking_fail_count: failCount, status: 'ISSUED',
        waybills: [{ carrier_code: '04', tracking_number: '12345678', status: 'REGISTERED' }],
      }]);
      const res = await runTrackingStage(makeCtx(fakeDb, baseNow), { adapter: mockAdapter });
      expect(res.ok).toBe(true);
      const updated = fakeDb.store.get('Companies/CC1/Shipments/ship-fail');
      expect(updated.tracking_fail_count).toBe(failCount + 1);
      expect(updated.tracking_next_at).toBe(baseNow + 60 * 60 * 1000);
    }
  });

  it('4회째 → tracking_next_at 이 같은 입력의 nextTrackingAt 반환값과 정확히 같음(nowMs = 2026-10-31T15:30Z 로 KST 날짜 경계 포함)·count 0', async () => {
    const boundaryNow = Date.parse('2026-10-31T15:30:00.000Z');
    const firstIssuedAt = boundaryNow - 86400000;
    const fakeDb = createTrackingFakeDb([{
      id: 'ship-4th', cc: 'CC1', tracking_next_at: boundaryNow - 100, tracking_fail_count: 3, status: 'ISSUED',
      waybills: [{ carrier_code: '04', tracking_number: '12345678', status: 'REGISTERED', added_at: new Date(firstIssuedAt) }],
    }]);
    const mockAdapter = { mode: 'api' as const, track: vi.fn().mockRejectedValue(new Error('api error')) };

    await runTrackingStage(makeCtx(fakeDb, boundaryNow), { adapter: mockAdapter });
    const updated = fakeDb.store.get('Companies/CC1/Shipments/ship-4th');
    const expectedAt = nextTrackingAt({
      firstIssuedAtMs: firstIssuedAt,
      shipmentStatus: 'ISSUED',
      waybillStatuses: ['REGISTERED'],
      nowMs: boundaryNow,
    });
    expect(updated.tracking_fail_count).toBe(0);
    expect(updated.tracking_next_at).toBe(expectedAt);
  });

  it('리스 경합(두 실행) → track 호출 1회분만', async () => {
    const fakeDb = createTrackingFakeDb([{
      id: 'ship-race', cc: 'CC1', tracking_next_at: baseNow - 100, status: 'ISSUED',
      waybills: [{ carrier_code: '04', tracking_number: '12345678', status: 'REGISTERED' }],
    }]);
    const mockAdapter = { mode: 'api' as const, track: vi.fn().mockResolvedValue({ status: 'IN_TRANSIT' }) };

    const [r1, r2] = await Promise.all([
      runTrackingStage(makeCtx(fakeDb, baseNow), { adapter: mockAdapter }),
      runTrackingStage(makeCtx(fakeDb, baseNow), { adapter: mockAdapter }),
    ]);
    expect(mockAdapter.track).toHaveBeenCalledTimes(1);
    expect(r1.processed + r2.processed).toBe(1);
    expect(r1.skipped + r2.skipped).toBe(1);
  });

  it('설정 꺼짐 → track 0·쓰기 0', async () => {
    const fakeDb = createTrackingFakeDb(
      [{ id: 'ship-off', cc: 'CC1', tracking_next_at: baseNow - 100, status: 'ISSUED', waybills: [{ carrier_code: '04', tracking_number: '12345678' }] }],
      { tracking_enabled: false }
    );
    const mockTrack = vi.fn();
    const res = await runTrackingStage(makeCtx(fakeDb, baseNow));

    expect(res.ok).toBe(true);
    expect(res.processed).toBe(0);
    expect(res.skipped).toBe(1);
    expect(mockTrack).toHaveBeenCalledTimes(0);
    expect(fakeDb.writes.length).toBe(0);
  });

  it('코인 관련 함수 호출 0', async () => {
    const fakeDb = createTrackingFakeDb([{
      id: 'ship-coin', cc: 'CC1', tracking_next_at: baseNow - 100, status: 'ISSUED',
      waybills: [{ carrier_code: '04', tracking_number: '12345678', status: 'REGISTERED' }],
    }]);
    const mockAdapter = { mode: 'api' as const, track: vi.fn().mockResolvedValue({ status: 'IN_TRANSIT' }) };
    await runTrackingStage(makeCtx(fakeDb, baseNow), { adapter: mockAdapter });

    for (const [key, d] of fakeDb.store.entries()) {
      if (key.includes('UsageMonthly')) expect(d.parcel_tracking_manual).toBeUndefined();
    }
  });

  it('남은 시간 부족 → 다음 항목 시작 0', async () => {
    const fakeDb = createTrackingFakeDb([{ id: 'ship-time', cc: 'CC1', tracking_next_at: baseNow - 100, status: 'ISSUED', waybills: [] }]);
    const mockAdapter = { mode: 'api' as const, track: vi.fn() };
    const res = await runTrackingStage(makeCtx(fakeDb, baseNow, 500), { adapter: mockAdapter });

    expect(res.processed).toBe(0);
    expect(res.skipped).toBe(1);
    expect(mockAdapter.track).toHaveBeenCalledTimes(0);
  });
});
