export type LeavePromotionLevel = 'notice' | 'urgent';

export interface LeavePromotionStatus {
  level: LeavePromotionLevel;
  daysLeft: number;
}

export interface LeavePromotionParams {
  availableHours: number;
  periodEnd?: string | null;
  today?: string | Date;
}

/**
 * 근로기준법 제61조(연차 유급휴가의 사용 촉진) 기준 화면 안내 유틸
 * - 소멸일까지 남은 일수가 90일 이하이고 잔여 시간 > 0 일 때 활성화
 *   - 30일 이하: 'urgent' (소멸 임박)
 *   - 90~31일: 'notice' (촉진 안내)
 * - 법적 서면 통보 절차를 대체하지 않으며, 시스템 화면용 안내입니다.
 */
export function leavePromotionStatus(params: LeavePromotionParams): LeavePromotionStatus | null {
  const { availableHours, periodEnd, today } = params;

  if (typeof availableHours !== 'number' || availableHours <= 0) {
    return null;
  }

  if (!periodEnd || typeof periodEnd !== 'string' || periodEnd === '-') {
    return null;
  }

  const parseUtcMidnight = (val?: string | Date): number | null => {
    if (!val) return null;
    if (val instanceof Date) {
      return Date.UTC(val.getUTCFullYear(), val.getUTCMonth(), val.getUTCDate());
    }
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(val.trim());
    if (!match) return null;
    const y = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const d = parseInt(match[3], 10);
    return Date.UTC(y, m - 1, d);
  };

  const endUtc = parseUtcMidnight(periodEnd);
  if (endUtc === null) return null;

  const currentUtc = today !== undefined ? parseUtcMidnight(today) : parseUtcMidnight(new Date());
  if (currentUtc === null) return null;

  const diffMs = endUtc - currentUtc;
  const daysLeft = Math.round(diffMs / (24 * 60 * 60 * 1000));

  if (daysLeft < 0 || daysLeft > 90) {
    return null;
  }

  if (daysLeft <= 30) {
    return { level: 'urgent', daysLeft };
  }

  return { level: 'notice', daysLeft };
}
