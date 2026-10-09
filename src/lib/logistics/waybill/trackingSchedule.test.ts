import { describe, it, expect } from 'vitest';
import { nextTrackingAt } from './trackingSchedule';

describe('nextTrackingAt (§11-6)', () => {
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

  it('출하 CANCELED -> null', () => {
    const res = nextTrackingAt({
      shipmentStatus: 'CANCELED',
      nowMs: new Date('2026-10-10T00:00:00.000Z').getTime(),
      waybillStatuses: ['IN_TRANSIT'],
    });
    expect(res).toBeNull();
  });

  it('송장 전부 종료(DELIVERED 또는 RETURNED) -> null', () => {
    expect(
      nextTrackingAt({
        shipmentStatus: 'SHIPPED',
        nowMs: new Date('2026-10-10T00:00:00.000Z').getTime(),
        waybillStatuses: ['DELIVERED'],
      })
    ).toBeNull();

    expect(
      nextTrackingAt({
        shipmentStatus: 'SHIPPED',
        nowMs: new Date('2026-10-10T00:00:00.000Z').getTime(),
        waybillStatuses: ['RETURNED'],
      })
    ).toBeNull();

    expect(
      nextTrackingAt({
        shipmentStatus: 'SHIPPED',
        nowMs: new Date('2026-10-10T00:00:00.000Z').getTime(),
        waybillStatuses: ['DELIVERED', 'RETURNED'],
      })
    ).toBeNull();
  });

  it('발행 30일째 직전 vs 30일째 vs 31일째 경계값 검증', () => {
    const firstIssuedAtMs = new Date('2026-10-01T00:00:00.000Z').getTime();

    // 1. 30일째 직전 (-1초) -> 내일 09:00 KST (null 아님)
    const justBefore30Days = firstIssuedAtMs + THIRTY_DAYS_MS - 1000;
    const resBefore = nextTrackingAt({
      firstIssuedAtMs,
      nowMs: justBefore30Days,
      waybillStatuses: ['IN_TRANSIT'],
    });
    expect(resBefore).not.toBeNull();

    // 2. 30일째 정각 -> null
    const exactly30Days = firstIssuedAtMs + THIRTY_DAYS_MS;
    const resExact = nextTrackingAt({
      firstIssuedAtMs,
      nowMs: exactly30Days,
      waybillStatuses: ['IN_TRANSIT'],
    });
    expect(resExact).toBeNull();

    // 3. 31일째 -> null
    const after31Days = firstIssuedAtMs + THIRTY_DAYS_MS + 24 * 60 * 60 * 1000;
    const resAfter = nextTrackingAt({
      firstIssuedAtMs,
      nowMs: after31Days,
      waybillStatuses: ['IN_TRANSIT'],
    });
    expect(resAfter).toBeNull();
  });

  it('UTC 14:59 경계: 2026-10-10 14:59:00 UTC (KST 23:59) -> 내일 2026-10-11 09:00 KST (2026-10-11 00:00 UTC)', () => {
    const nowMs = new Date('2026-10-10T14:59:00.000Z').getTime();
    const res = nextTrackingAt({
      nowMs,
      waybillStatuses: ['IN_TRANSIT'],
    });

    const expectedMs = new Date('2026-10-11T00:00:00.000Z').getTime();
    expect(res).toBe(expectedMs);
  });

  it('UTC 15:00 경계: 2026-10-10 15:00:00 UTC (KST 10-11 00:00) -> 내일 2026-10-12 09:00 KST (2026-10-12 00:00 UTC)', () => {
    const nowMs = new Date('2026-10-10T15:00:00.000Z').getTime();
    const res = nextTrackingAt({
      nowMs,
      waybillStatuses: ['IN_TRANSIT'],
    });

    const expectedMs = new Date('2026-10-12T00:00:00.000Z').getTime();
    expect(res).toBe(expectedMs);
  });
});
