export const DUE_SOON_DAYS = 30;

export type CalibrationStatusType = 'none' | 'ok' | 'due_soon' | 'overdue' | 'out_of_service';

/**
 * 계측기 차기 교정 예정일(nextDueAt)과 기준 시각(now)을 비교하여 교정 상태를 산출합니다.
 * - instStatus가 'out_of_service'이면 항상 'out_of_service' (우선)
 * - nextDueAt이 없으면 'none'
 * - nextDueAt이 기준 시각보다 이전(만기 초과)이면 'overdue'
 * - 만기까지 남은 일수가 DUE_SOON_DAYS(30일) 이하이면 'due_soon'
 * - 만기까지 남은 일수가 30일 초과이면 'ok'
 */
export function calibrationStatus(
  nextDueAt: Date | null,
  now: Date = new Date(),
  instStatus?: string
): CalibrationStatusType {
  if (instStatus === 'out_of_service') return 'out_of_service';
  if (!nextDueAt || isNaN(nextDueAt.getTime())) return 'none';

  const diffMs = nextDueAt.getTime() - now.getTime();
  if (diffMs < 0) return 'overdue';

  const diffDays = diffMs / (1000 * 60 * 60 * 24);
  if (diffDays <= DUE_SOON_DAYS) return 'due_soon';

  return 'ok';
}
