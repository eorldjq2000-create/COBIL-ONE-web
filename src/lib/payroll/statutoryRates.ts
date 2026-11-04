export interface StatutoryRates {
  pensionRate: number;
  pensionCap: number;
  pensionFloor: number;
  healthRate: number;
  longTermCareRate: number;
  employmentRate: number;
}

/** 법정 공통 상수 단일 정의 (ADM-F7a) */
export const DEFAULT_EMPLOYER_STABILIZATION_RATE = 0.0025; // 고용안정·직업능력개발 기본요율 (0.25%)
export const DEFAULT_LOCAL_TAX_RATE = 0.1;                 // 개인지방소득세율 (소득세의 10%)
export const DEFAULT_FREELANCER_TAX_RATE = 0.03;           // 3.3% 프리랜서 사업소득세율 (3%)
export const DEFAULT_MEAL_DEDUCTION_LIMIT = 200000;        // 식대 비과세 월 한도 (200,000원)

export interface StatutoryRatePeriod {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  rates: StatutoryRates;
}

export const STATUTORY_RATE_SCHEDULE: StatutoryRatePeriod[] = [
  {
    startDate: '0000-01-01',
    endDate: '2025-06-30',
    rates: {
      pensionRate: 0.045,
      pensionCap: 6170000,
      pensionFloor: 390000,
      healthRate: 0.03545,
      longTermCareRate: 0.1295,
      employmentRate: 0.009,
    },
  },
  {
    startDate: '2025-07-01',
    endDate: '2025-12-31',
    rates: {
      pensionRate: 0.045,
      pensionCap: 6370000,
      pensionFloor: 400000,
      healthRate: 0.03545,
      longTermCareRate: 0.1295,
      employmentRate: 0.009,
    },
  },
  {
    startDate: '2026-01-01',
    endDate: '2026-06-30',
    rates: {
      pensionRate: 0.0475,
      pensionCap: 6370000,
      pensionFloor: 400000,
      healthRate: 0.03595,
      longTermCareRate: 0.1314,
      employmentRate: 0.009,
    },
  },
  {
    startDate: '2026-07-01',
    endDate: '9999-12-31',
    rates: {
      pensionRate: 0.0475,
      pensionCap: 6590000,
      pensionFloor: 410000,
      healthRate: 0.03595,
      longTermCareRate: 0.1314,
      employmentRate: 0.009,
    },
  },
];

const kstFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function toKSTDateString(payDate?: Date | string | null): string {
  if (!payDate) {
    return kstFormatter.format(new Date());
  }

  if (payDate instanceof Date) {
    return kstFormatter.format(payDate);
  }

  if (typeof payDate === 'string') {
    const trimmed = payDate.trim();
    if (/^\d{4}-\d{2}$/.test(trimmed)) {
      return `${trimmed}-01`;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) {
      return kstFormatter.format(parsed);
    }
  }

  return kstFormatter.format(new Date());
}

export function getStatutoryRates(payDate?: Date | string | null): StatutoryRates {
  const kstDate = toKSTDateString(payDate);

  const firstPeriod = STATUTORY_RATE_SCHEDULE[0];
  if (kstDate < firstPeriod.startDate) {
    return firstPeriod.rates;
  }

  const lastPeriod = STATUTORY_RATE_SCHEDULE[STATUTORY_RATE_SCHEDULE.length - 1];
  if (kstDate > lastPeriod.endDate) {
    return lastPeriod.rates;
  }

  const matched = STATUTORY_RATE_SCHEDULE.find(
    (period) => period.startDate <= kstDate && kstDate <= period.endDate
  );

  return matched ? matched.rates : lastPeriod.rates;
}
