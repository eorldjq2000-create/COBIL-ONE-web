import { kstMidnight, KST_OFFSET_MS } from '@/lib/kst';
import { TrackingStatus } from './waybill';

export interface NextTrackingScheduleParams {
  firstIssuedAtMs?: number | null;
  shipmentStatus?: string | null;
  waybillStatuses?: TrackingStatus[] | null;
  nowMs: number;
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * 다음 배송조회 예정 시각(ms)을 계산하는 순수 함수.
 * - 출하 CANCELED -> null
 * - 송장 전부 종료(DELIVERED 또는 RETURNED) -> null
 * - nowMs >= firstIssuedAtMs + 30일 -> null
 * - 그 밖 = 내일 09:00 KST
 */
export function nextTrackingAt({
  firstIssuedAtMs,
  shipmentStatus,
  waybillStatuses,
  nowMs,
}: NextTrackingScheduleParams): number | null {
  if (shipmentStatus === 'CANCELED') {
    return null;
  }

  if (
    Array.isArray(waybillStatuses) &&
    waybillStatuses.length > 0 &&
    waybillStatuses.every((s) => s === 'DELIVERED' || s === 'RETURNED')
  ) {
    return null;
  }

  if (
    typeof firstIssuedAtMs === 'number' &&
    !Number.isNaN(firstIssuedAtMs) &&
    nowMs >= firstIssuedAtMs + THIRTY_DAYS_MS
  ) {
    return null;
  }

  const tomorrowMidnightKst = kstMidnight(-1, new Date(nowMs));
  return tomorrowMidnightKst.getTime() + KST_OFFSET_MS;
}
