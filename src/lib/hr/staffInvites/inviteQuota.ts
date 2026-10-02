export interface ComputeSeatParams {
  currentStaff: number;
  pendingInvites: number;
  adding: number;
  maxStaff: number;
}

export interface SeatUsageResult {
  allowed: boolean;
  remaining: number;
  current: number;
  pending: number;
  adding: number;
  max: number;
}

/**
 * 직원 정원 계산 순수 함수
 * 정원 예약 공식: (현재 직원 수 + 유효 대기 초대 수 + 신규 추가 수) <= 최대 허용 인원
 */
export function computeSeatUsage(params: ComputeSeatParams): SeatUsageResult {
  const current = Math.max(0, params.currentStaff || 0);
  const pending = Math.max(0, params.pendingInvites || 0);
  const adding = Math.max(0, params.adding || 0);
  const max = Math.max(0, params.maxStaff || 0);

  const totalCommitted = current + pending + adding;
  const remaining = max - totalCommitted;
  const allowed = totalCommitted <= max;

  return {
    allowed,
    remaining,
    current,
    pending,
    adding,
    max,
  };
}
