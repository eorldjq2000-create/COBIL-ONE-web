import { describe, expect, it, vi } from 'vitest';
import { mergeTrackingInTx } from './trackingMerge';

describe('trackingMerge — mergeTrackingInTx', () => {
  const cc = 'COMP_TEST';
  const shipmentId = 'SHIP_001';

  function createMockDb(initialShipment: any, initialMonthly: any = {}) {
    let updatedShipment: any = null;
    let setMonthly: any = null;
    const shipmentDoc = {
      get: vi.fn(async () => ({ exists: Boolean(initialShipment), data: () => initialShipment })),
      update: vi.fn(async (d: any) => { updatedShipment = d; }),
    };
    const monthlyDoc = {
      get: vi.fn(async () => ({ exists: Boolean(initialMonthly), data: () => initialMonthly })),
      set: vi.fn(async (data: any, opts: any) => { setMonthly = { data, opts }; }),
    };
    const mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn((sub: string) => ({
            doc: vi.fn(() => (sub === 'Shipments' ? shipmentDoc : monthlyDoc)),
          })),
        })),
      })),
    };
    const mockTx = {
      get: vi.fn(async (ref: any) => ref.get()),
      update: vi.fn((ref: any, d: any) => ref.update(d)),
      set: vi.fn((ref: any, d: any, o?: any) => ref.set(d, o)),
    };
    return {
      mockDb,
      mockTx,
      getUpdatedShipment: () => updatedShipment,
      getSetMonthly: () => setMonthly || { data: null, opts: null },
    };
  }

  it('1. 조회 사이에 송장이 지워졌으면 반영 안 함', async () => {
    const initialShipment = {
      status: 'SHIPPED',
      waybills: [{ tracking_number: 'WB_1', carrier_code: 'CJ', status: 'REGISTERED' }],
    };
    const { mockDb, mockTx, getUpdatedShipment } = createMockDb(initialShipment);
    const results = [
      { tracking_number: 'WB_1', status: 'IN_TRANSIT' as const, status_text: '배송중' },
      { tracking_number: 'WB_2', status: 'DELIVERED' as const, status_text: '배달완료' },
    ];
    const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();
    const res = await mergeTrackingInTx(mockTx, mockDb, { cc, shipmentId, results, nowMs });

    expect(res.waybills).toHaveLength(1);
    expect(res.waybills[0].tracking_number).toBe('WB_1');
    expect(res.waybills[0].status).toBe('IN_TRANSIT');
    const updated = getUpdatedShipment();
    expect(updated.waybills).toHaveLength(1);
    expect(updated.waybills[0].tracking_number).toBe('WB_1');
  });

  it('2. UNKNOWN 은 기존 status 유지', async () => {
    const initialShipment = {
      status: 'SHIPPED',
      waybills: [{ tracking_number: 'WB_1', carrier_code: 'CJ', status: 'IN_TRANSIT', status_text: '기존배송중' }],
    };
    const { mockDb, mockTx } = createMockDb(initialShipment);
    const results = [{ tracking_number: 'WB_1', status: 'UNKNOWN' as const, status_text: '조회불가' }];
    const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();

    const res = await mergeTrackingInTx(mockTx, mockDb, { cc, shipmentId, results, nowMs });
    expect(res.waybills[0].status).toBe('IN_TRANSIT');
    expect(res.waybills[0].status_text).toBe('기존배송중');
  });

  it('3. 같은 달 두 번째 조회는 newlyTracked 0', async () => {
    const initialShipment = {
      status: 'SHIPPED',
      waybills: [{ tracking_number: 'WB_1', carrier_code: 'CJ', status: 'REGISTERED', tracked_month: '2026-10' }],
    };
    const { mockDb, mockTx, getSetMonthly } = createMockDb(initialShipment);
    const results = [{ tracking_number: 'WB_1', status: 'IN_TRANSIT' as const, status_text: '배송중' }];
    const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();

    const res = await mergeTrackingInTx(mockTx, mockDb, { cc, shipmentId, results, nowMs });
    expect(res.newlyTracked).toBe(0);
    expect(getSetMonthly().data).toBeNull();
  });

  it('4. KST 월 경계(10-31T15:30Z = 11월)', async () => {
    const initialShipment = {
      status: 'SHIPPED',
      waybills: [{ tracking_number: 'WB_1', carrier_code: 'CJ', status: 'REGISTERED', tracked_month: '2026-10' }],
    };
    const { mockDb, mockTx, getSetMonthly } = createMockDb(initialShipment);
    const results = [{ tracking_number: 'WB_1', status: 'IN_TRANSIT' as const, status_text: '배송중' }];
    const boundaryNowMs = new Date('2026-10-31T15:30:00.000Z').getTime();

    const res = await mergeTrackingInTx(mockTx, mockDb, { cc, shipmentId, results, nowMs: boundaryNowMs });
    expect(res.newlyTracked).toBe(1);
    expect(res.waybills[0].tracked_month).toBe('2026-11');
    expect(getSetMonthly().data).toBeDefined();
  });

  it('5. 월 문서가 중첩 객체(점 키 0) + increment', async () => {
    const initialShipment = {
      status: 'SHIPPED',
      waybills: [{ tracking_number: 'WB_1', carrier_code: 'CJ', status: 'REGISTERED' }],
    };
    const { mockDb, mockTx, getSetMonthly } = createMockDb(initialShipment);
    const results = [{ tracking_number: 'WB_1', status: 'IN_TRANSIT' as const, status_text: '배송중' }];
    const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();

    const res = await mergeTrackingInTx(mockTx, mockDb, { cc, shipmentId, results, nowMs });
    expect(res.newlyTracked).toBe(1);
    const { data, opts } = getSetMonthly();
    expect(opts).toEqual({ merge: true });
    expect(data['parcel_tracking.count']).toBeUndefined();
    expect(data.parcel_tracking).toBeDefined();
    expect(typeof data.parcel_tracking).toBe('object');
    expect(data.parcel_tracking.count).toBeDefined();
  });

  it('6. update 및 set 데이터에 undefined 프로퍼티가 전혀 없음', async () => {
    const initialShipment = {
      status: 'SHIPPED',
      waybills: [{ tracking_number: 'WB_1', carrier_code: 'CJ', added_at: '2026-10-01' }],
    };
    const { mockDb, mockTx, getUpdatedShipment, getSetMonthly } = createMockDb(initialShipment);
    const results = [{ tracking_number: 'WB_1', status: 'DELIVERED' as const }];
    const nowMs = new Date('2026-10-10T12:00:00+09:00').getTime();

    await mergeTrackingInTx(mockTx, mockDb, { cc, shipmentId, results, nowMs });
    const updated = getUpdatedShipment();
    for (const [key, value] of Object.entries(updated)) {
      expect(value, `key "${key}" must not be undefined`).not.toBeUndefined();
    }
    for (const wb of updated.waybills) {
      for (const [key, value] of Object.entries(wb)) {
        expect(value, `wb key "${key}" must not be undefined`).not.toBeUndefined();
      }
    }
    const { data } = getSetMonthly();
    if (data) {
      for (const [key, value] of Object.entries(data)) {
        expect(value, `monthly key "${key}" must not be undefined`).not.toBeUndefined();
      }
    }
  });
});
