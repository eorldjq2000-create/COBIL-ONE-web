import { kstEndOfDayAfter } from '../kst';
import { DRIVER_REVERT_WINDOW_MS } from './dispatchPolicy';

export type DriverLinkState =
  | 'ACTIVE'
  | 'UNDO_ONLY'
  | 'REWORK_ONLY'
  | 'REVOKED'
  | 'LOCKED'
  | 'EXPIRED';

export type DriverLinkScope = 'FULL' | 'UNDO_ONLY' | 'REWORK_ONLY' | 'NONE';

export interface DriverLinkScopeInput {
  state: DriverLinkState | string;
  expires_at: number;
  undo_until?: number | null;
  rework_shipment_id?: string | null;
  [key: string]: unknown;
}

export interface StopForExpiryCheck {
  status: string;
  driver_revert_used?: boolean;
  first_done_at?: number | null;
  done_at?: number | null;
  completed_by?: string;
  completed_link_id?: string;
  driver_link_id?: string;
  by?: string;
  [key: string]: unknown;
}

export type NextLinkStateResult =
  | { state: 'REVOKED' }
  | { state: 'UNDO_ONLY'; undo_until: number };

/**
 * 배송일 기준 기사 링크 만료 시각 계산
 * 배송일 다음 날 23:59:59.999 KST 의 밀리초 타임스탬프 반환
 */
export function linkExpiresAt(deliveryDateKst: string | Date): number {
  const fromDate = typeof deliveryDateKst === 'string'
    ? new Date(`${deliveryDateKst}T00:00:00+09:00`)
    : deliveryDateKst;
  return kstEndOfDayAfter(fromDate, { days: 1 }).getTime();
}

/**
 * 기사 링크의 현재 접근 권한 범위 계산 (순수 함수)
 * - REVOKED, LOCKED, EXPIRED 또는 expires_at 초과 시 -> 'NONE'
 * - ACTIVE -> 만료 전이면 'FULL'
 * - UNDO_ONLY -> undo_until 전이면 'UNDO_ONLY', 지났으면 크론 없이도 즉시 'NONE'
 * - REWORK_ONLY -> 만료 전이면 'REWORK_ONLY'
 */
export function linkAccessScope(
  link: DriverLinkScopeInput | null | undefined,
  nowMs: number
): DriverLinkScope {
  if (!link || !link.state) {
    return 'NONE';
  }

  const { state, expires_at, undo_until } = link;

  if (state === 'REVOKED' || state === 'LOCKED' || state === 'EXPIRED') {
    return 'NONE';
  }

  if (typeof expires_at === 'number' && nowMs >= expires_at) {
    return 'NONE';
  }

  if (state === 'ACTIVE') {
    return 'FULL';
  }

  if (state === 'UNDO_ONLY') {
    if (typeof undo_until === 'number' && nowMs <= undo_until) {
      return 'UNDO_ONLY';
    }
    return 'NONE';
  }

  if (state === 'REWORK_ONLY') {
    return 'REWORK_ONLY';
  }

  return 'NONE';
}

function isStopCompletedByThisLink(stop: StopForExpiryCheck, linkId: string): boolean {
  const stopLink = stop.completed_link_id ?? stop.driver_link_id ?? (
    typeof stop.completed_by === 'string'
      ? (stop.completed_by.startsWith('driver:') ? stop.completed_by.slice(7) : stop.completed_by)
      : (typeof stop.by === 'string' ? (stop.by.startsWith('driver:') ? stop.by.slice(7) : stop.by) : undefined)
  );

  if (stopLink !== undefined && stopLink !== linkId) {
    return false;
  }
  return true;
}

/**
 * 모든 정차 완료/종료 후 기사 링크의 다음 상태 계산
 * - 이 링크가 완료했고 driver_revert_used 가 아니며 first_done_at + 30분 > nowMs 인 정차 탐색
 * - 되돌릴 수 있는 정차가 있으면 UNDO_ONLY (undo_until = 가장 늦은 first_done_at + 30분)
 * - 없으면 즉시 REVOKED
 */
export function nextLinkStateAfterAllDone(
  stops: ReadonlyArray<StopForExpiryCheck>,
  linkId: string,
  nowMs: number
): NextLinkStateResult {
  const revertibleUntilList: number[] = [];

  for (const stop of stops) {
    if (stop.status !== 'DONE') {
      continue;
    }
    if (stop.driver_revert_used) {
      continue;
    }
    if (typeof stop.first_done_at !== 'number') {
      continue;
    }
    if (!isStopCompletedByThisLink(stop, linkId)) {
      continue;
    }

    const windowEnd = stop.first_done_at + DRIVER_REVERT_WINDOW_MS;
    if (windowEnd > nowMs) {
      revertibleUntilList.push(windowEnd);
    }
  }

  if (revertibleUntilList.length === 0) {
    return { state: 'REVOKED' };
  }

  const maxUndoUntil = Math.max(...revertibleUntilList);
  return {
    state: 'UNDO_ONLY',
    undo_until: maxUndoUntil,
  };
}
