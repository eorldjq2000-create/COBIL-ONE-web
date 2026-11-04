import { type FiscalYearRange } from './types';

/**
 * 회사 문서 또는 회계 설정에서 회계연도 시작월을 결정합니다.
 * 설정이 없거나 유효하지 않으면 기본값 1(1월)을 반환합니다.
 */
export function resolveFiscalYearStartMonth(
  companyData?: Record<string, unknown> | null,
  accountingConfig?: Record<string, unknown> | null
): number {
  const candidate =
    accountingConfig?.fiscal_year_start_month ??
    accountingConfig?.fiscalYearStartMonth ??
    companyData?.fiscal_year_start_month ??
    companyData?.fiscalYearStartMonth;

  const parsed = Number(candidate);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 12) {
    return parsed;
  }
  return 1;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function getLastDayOfMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

/**
 * 대상 연도와 시작월을 기반으로 12개월의 시작/종료일 및 월 목록을 계산합니다.
 */
export function getFiscalYearRange(year: number, startMonth = 1): FiscalYearRange {
  if (!Number.isInteger(year) || year < 1900 || year > 2100) {
    throw new Error(`유효하지 않은 회계연도입니다: ${year}`);
  }
  const sm = Number.isInteger(startMonth) && startMonth >= 1 && startMonth <= 12 ? startMonth : 1;

  const months: string[] = [];
  let curYear = year;
  let curMonth = sm;

  for (let i = 0; i < 12; i++) {
    months.push(`${curYear}-${pad(curMonth)}`);
    curMonth++;
    if (curMonth > 12) {
      curMonth = 1;
      curYear++;
    }
  }

  const startYear = year;
  const startDate = `${startYear}-${pad(sm)}-01`;

  const lastMonthStr = months[11];
  const [endYStr, endMStr] = lastMonthStr.split('-');
  const endY = Number(endYStr);
  const endM = Number(endMStr);
  const lastDay = getLastDayOfMonth(endY, endM);
  const endDate = `${endY}-${pad(endM)}-${pad(lastDay)}`;

  const nextY = sm === 1 ? year + 1 : endY;
  const nextM = sm === 1 ? 1 : (endM === 12 ? 1 : endM + 1);
  const nextYearStartDate = sm === 1 ? `${year + 1}-01-01` : `${nextY}-${pad(nextM)}-01`;

  return {
    year,
    startMonth: sm,
    startDate,
    endDate,
    months,
    nextYearStartDate,
  };
}
