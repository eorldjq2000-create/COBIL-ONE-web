import { SlaTier, DEFAULT_BILLING_POLICY } from './billingPolicy';
import { toKstDate, DateLike } from '../kst';

/**
 * 장애 시작/종료 시각으로부터 지속 시간(시간 단위 소수점)을 계산합니다.
 */
export function calculateIncidentDurationHours(
  startedAt: DateLike,
  endedAt: DateLike
): number {
  const start = toKstDate(startedAt);
  const end = toKstDate(endedAt);

  if (!start || !end) return 0;

  const diffMs = end.getTime() - start.getTime();
  if (diffMs <= 0) return 0;

  return diffMs / (1000 * 60 * 60);
}

/**
 * 장애 시간 및 제외 사유를 바탕으로 무상기간 보상 일수를 계산합니다.
 * - 제외 사유(사전 공지 점검, 고객 귀책, 불가항력 등)가 있으면 0일
 * - SLA 티어(예: 3h→1일, 12h→3일, 24h→7일) 기준 부합하는 최고 티어의 일수 반환
 */
export function calculateCompensationDays(
  durationHours: number,
  tiers: SlaTier[] = DEFAULT_BILLING_POLICY.sla_tiers,
  exemptReason?: string | null
): number {
  // 1. 제외 사유가 있는 경우 보상 0일
  if (exemptReason && typeof exemptReason === 'string' && exemptReason.trim().length > 0) {
    return 0;
  }

  // 2. 유효하지 않은 지속시간
  if (typeof durationHours !== 'number' || isNaN(durationHours) || durationHours <= 0) {
    return 0;
  }

  if (!Array.isArray(tiers) || tiers.length === 0) {
    return 0;
  }

  // 3. 오름차순 티어 정렬 후 역순 탐색
  const sortedTiers = [...tiers].sort((a, b) => a.hours - b.hours);

  for (let i = sortedTiers.length - 1; i >= 0; i--) {
    if (durationHours >= sortedTiers[i].hours) {
      return sortedTiers[i].days;
    }
  }

  return 0;
}
