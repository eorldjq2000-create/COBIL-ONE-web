export type LeaveMode = 'HIRE_DATE' | 'FISCAL_JAN1' | 'OFF';
export type LeaveBucket = 'ANNUAL' | 'MONTHLY';

export interface LeaveGrant {
  bucket: LeaveBucket;
  days: number; // 정수
  grantDate: string; // YYYY-MM-DD
  expireDate: string; // YYYY-MM-DD, 양끝 포함
  basis: 'MONTHLY_ACCRUAL' | 'ANNIVERSARY' | 'FISCAL_PRORATED' | 'FISCAL_ANNUAL' | 'LOW_ATTENDANCE_MONTHLY';
  hours?: number; // 정수. 판례 비례로 줄었을 때만 있다. 없으면 days×8
  projected?: boolean; // 판정 기간이 today 뒤까지 이어져 미래 날을 출근으로 가정함
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if ([4, 6, 9, 11].includes(month)) return 30;
  return 31;
}

export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseDateParts(dateStr: string): { y: number; m: number; d: number } {
  const [y, m, d] = dateStr.split('-').map((v) => parseInt(v, 10));
  return { y, m, d };
}

export function formatDate(y: number, m: number, d: number): string {
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

/** 민법 160조: from + months 의 같은 날짜, 없으면 다음 달 1일 */
export function addMonthsCivil(date: string, months: number): string {
  const { y, m, d } = parseDateParts(date);
  const totalMonths = y * 12 + (m - 1) + months;
  let targetYear = Math.floor(totalMonths / 12);
  let targetMonth = (totalMonths % 12) + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);

  if (d <= maxDay) {
    return formatDate(targetYear, targetMonth, d);
  }
  // 같은 날짜가 없으면 다음 달 1일
  targetMonth += 1;
  if (targetMonth > 12) {
    targetMonth = 1;
    targetYear += 1;
  }
  return formatDate(targetYear, targetMonth, 1);
}

/** Calendar date +/- days without timezone offset issues */
export function addDaysCivil(date: string, days: number): string {
  const { y, m, d } = parseDateParts(date);
  const utcMs = Date.UTC(y, m - 1, d) + days * 86400000;
  const res = new Date(utcMs);
  return formatDate(res.getUTCFullYear(), res.getUTCMonth() + 1, res.getUTCDate());
}

/** Inclusive day count between two calendar dates */
export function countDaysBetweenInclusive(startDate: string, endDate: string): number {
  const p1 = parseDateParts(startDate);
  const p2 = parseDateParts(endDate);
  const t1 = Date.UTC(p1.y, p1.m - 1, p1.d);
  const t2 = Date.UTC(p2.y, p2.m - 1, p2.d);
  if (t2 < t1) return 0;
  return Math.round((t2 - t1) / 86400000) + 1;
}

/** Y년 1월 1일 기준 입사일로부터 센 완료 연수 (만 근속연수) */
export function computeCompletedYears(joinDate: string, targetDate: string): number {
  const jp = parseDateParts(joinDate);
  const tp = parseDateParts(targetDate);
  let years = tp.y - jp.y;
  if (tp.m < jp.m || (tp.m === jp.m && tp.d < jp.d)) {
    years -= 1;
  }
  return Math.max(0, years);
}

/** asOf 로 거르기 전 전체 부여 목록. joinDate 없음·OFF·asOf<joinDate → [] */
export function computeAllLeaveGrants(p: {
  joinDate: string | null;
  asOf: string;
  mode: LeaveMode;
}): LeaveGrant[] {
  const { joinDate, asOf, mode } = p;
  if (!joinDate || mode === 'OFF' || asOf < joinDate) {
    return [];
  }

  const allGrants: LeaveGrant[] = [];
  const jp = parseDateParts(joinDate);
  const ap = parseDateParts(asOf);

  // 1. 월차(MONTHLY) 계산 - HIRE_DATE와 FISCAL_JAN1 공통
  // k=1..11, 발생일 = 입사일+k개월, 소멸일 = 1주년 전날
  const firstAnniversary = addMonthsCivil(joinDate, 12);
  const monthlyExpire = addDaysCivil(firstAnniversary, -1);

  for (let k = 1; k <= 11; k++) {
    const grantDate = addMonthsCivil(joinDate, k);
    allGrants.push({
      bucket: 'MONTHLY',
      days: 1,
      grantDate,
      expireDate: monthlyExpire,
      basis: 'MONTHLY_ACCRUAL',
    });
  }

  // 2. 연차(ANNUAL) 계산
  if (mode === 'HIRE_DATE') {
    // n=1,2,... 발생일 = 입사일+n년. 일수 = min(25, 15 + floor((n-1)/2)). 소멸 = 다음 발생일 전날
    const maxYears = Math.max(1, ap.y - jp.y + 2);
    for (let n = 1; n <= maxYears; n++) {
      const grantDate = addMonthsCivil(joinDate, n * 12);
      const nextGrantDate = addMonthsCivil(joinDate, (n + 1) * 12);
      const expireDate = addDaysCivil(nextGrantDate, -1);
      const days = Math.min(25, 15 + Math.floor((n - 1) / 2));
      allGrants.push({
        bucket: 'ANNUAL',
        days,
        grantDate,
        expireDate,
        basis: 'ANNIVERSARY',
      });
      if (grantDate > asOf) break;
    }
  } else if (mode === 'FISCAL_JAN1') {
    // 입사 다음해 1월1일: 비례 연차 = ceil(15 * 입사연도 재직일수 / 입사연도 일수)
    const nextYear = jp.y + 1;
    const yearDays = daysInYear(jp.y);
    const servedDays = countDaysBetweenInclusive(joinDate, `${jp.y}-12-31`);
    const proratedDays = Math.ceil((15 * servedDays) / yearDays);

    allGrants.push({
      bucket: 'ANNUAL',
      days: proratedDays,
      grantDate: `${nextYear}-01-01`,
      expireDate: `${nextYear}-12-31`,
      basis: 'FISCAL_PRORATED',
    });

    // Y >= 입사연도+2: 1월1일에 min(25, 15 + floor((c-1)/2)), c = Y년 1월1일 기준 만 근속연수
    const targetEndYear = Math.max(nextYear + 1, ap.y + 1);
    for (let Y = jp.y + 2; Y <= targetEndYear; Y++) {
      const jan1 = `${Y}-01-01`;
      const c = computeCompletedYears(joinDate, jan1);
      const days = Math.min(25, 15 + Math.floor((c - 1) / 2));
      allGrants.push({
        bucket: 'ANNUAL',
        days,
        grantDate: jan1,
        expireDate: `${Y}-12-31`,
        basis: 'FISCAL_ANNUAL',
      });
    }
  }

  return allGrants;
}

/** asOf 시점에 유효한(grantDate ≤ asOf ≤ expireDate) 부여 목록. joinDate 없음·OFF·asOf<joinDate → [] */
export function computeLeaveGrants(p: { joinDate: string | null; asOf: string; mode: LeaveMode }): LeaveGrant[] {
  return computeAllLeaveGrants(p).filter((g) => g.grantDate <= p.asOf && p.asOf <= g.expireDate);
}
