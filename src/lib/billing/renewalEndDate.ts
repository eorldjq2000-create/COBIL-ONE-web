import { kstEndOfDayAfter, KST_OFFSET_MS } from '@/lib/kst';

/**
 * 갱신 만료일 계산:
 * base = (currentEnd 가 있고 now 보다 뒤면 currentEnd, 아니면 now),
 * base 로부터 months 개월 뒤 날의 KST 23:59:59.999 (kstEndOfDayAfter 재사용).
 * 월말(1/31 → 2/28·29) 처리는 기존 헬퍼 규칙 그대로.
 */
export function computeRenewalEndDate(
  currentEnd: Date | null,
  now: Date,
  months = 1
): Date {
  const base = currentEnd && currentEnd.getTime() > now.getTime() ? currentEnd : now;
  const res = kstEndOfDayAfter(base, { months });

  // 월말(1/31 → 2/28·29) 처리:
  // kstEndOfDayAfter 가 JS setUTCMonth rollover 로 인해 다음 달로 넘어간 경우,
  // 목표 월의 말일(2/28 또는 2/29) 23:59:59.999 KST 로 보정
  const baseKst = new Date(base.getTime() + KST_OFFSET_MS);
  const targetMonth = (baseKst.getUTCMonth() + months) % 12;
  const resKst = new Date(res.getTime() + KST_OFFSET_MS);

  if (resKst.getUTCMonth() !== targetMonth) {
    resKst.setUTCDate(0);
    resKst.setUTCHours(23, 59, 59, 999);
    return new Date(resKst.getTime() - KST_OFFSET_MS);
  }

  return res;
}

/**
 * 같은 모듈 구성의 갱신인지 판정:
 * 현재 활성 모듈 목록 및 추가 좌석 수가 신청된 모듈 구성과 완벽히 일치하는지 검사
 */
export function isSameModuleConfig(
  companyData: Record<string, unknown> | null | undefined,
  selectedModules: Record<string, unknown> | null | undefined,
  extraSeats?: Record<string, unknown> | null | undefined
): boolean {
  if (!companyData || companyData.subscriptionStatus !== 'ACTIVE') return false;

  const activeMods = (companyData.activeModules || {}) as Record<string, { status?: string }>;
  const currentActiveIds = Object.keys(activeMods)
    .filter((m) => activeMods[m]?.status === 'ACTIVE')
    .sort();

  const selectedIds = Object.keys(selectedModules || {})
    .filter((m) => Boolean(selectedModules?.[m]))
    .sort();

  if (currentActiveIds.length === 0 || currentActiveIds.length !== selectedIds.length) {
    return false;
  }

  for (let i = 0; i < currentActiveIds.length; i++) {
    if (currentActiveIds[i] !== selectedIds[i]) return false;
  }

  const curSeats = (companyData.moduleSeats || {}) as Record<string, { extra?: number }>;
  const newSeats = (extraSeats || {}) as Record<string, number>;
  for (const m of currentActiveIds) {
    const curExtra = Number(curSeats[m]?.extra || 0);
    const newExtra = Number(newSeats[m] || 0);
    if (curExtra !== newExtra) return false;
  }

  return true;
}
