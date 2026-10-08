export type BranchIsolationState = 'unknown' | 'off' | 'on';
export type ConfirmedIsolationState = 'off' | 'on' | undefined;

/**
 * state가 unknown(또는 undefined)이면 이전 확정(prev)을 유지하고,
 * 'off' 또는 'on'이면 새 확정 상태로 갱신한다.
 */
export function nextConfirmed(
  prev: ConfirmedIsolationState,
  state: BranchIsolationState | undefined
): ConfirmedIsolationState {
  if (state === 'off' || state === 'on') {
    return state;
  }
  return prev;
}

/**
 * 직전 확정 상태가 'off'이고 현재 상태가 'on'으로 전환되었으며,
 * 전사 조회 권한자가 아니고(지점 직원), 아직 정리를 실행하지 않은 경우에만 캐시 정리를 수행한다.
 */
export function shouldPurgeOnSwitch(
  prevConfirmed: ConfirmedIsolationState,
  state: BranchIsolationState | undefined,
  companyWide: boolean,
  alreadyPurged: boolean
): boolean {
  return (
    prevConfirmed === 'off' &&
    state === 'on' &&
    !companyWide &&
    !alreadyPurged
  );
}
