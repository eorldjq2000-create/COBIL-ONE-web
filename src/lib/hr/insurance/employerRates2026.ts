import { DEFAULT_EMPLOYER_STABILIZATION_RATE } from '@/lib/payroll/statutoryRates';

export interface EmployerRatesConfig {
  version: string;
  verified: false;
  effectiveYear: number;
  sourceNote: string;
  rates: {
    pensionRatePercent: number;
    healthRatePercent: number;
    longTermCareRatePercent: number;
    employmentUnemploymentRatePercent: number;
    employmentStabilizationRatePercent: number;
    employmentRatePercent: number;
    industrialRatePercent: number | null;
  };
}

/**
 * 2026년도 사업주 부담 4대보험 법정 요율 초안
 * - 건강보험: 근로자와 동일(3.595%)
 * - 장기요양: 근로자와 동일(건강보험료의 13.14%)
 * - 국민연금: 근로자와 동일(4.75%)
 * - 고용보험: 실업급여(0.9%) + 고용안정·직업능력개발(기본 0.25%) = 1.15%
 * - 산재보험: 사업장 업종별 상이 (기본값 null)
 */
export const EMPLOYER_RATES_2026: EmployerRatesConfig = {
  version: '2026.1-draft',
  verified: false,
  effectiveYear: 2026,
  sourceNote: '고용보험법 시행령 및 2026년 사업주 4대보험 요율 개발자 초안',
  rates: {
    pensionRatePercent: 4.75,
    healthRatePercent: 3.595,
    longTermCareRatePercent: 13.14,
    employmentUnemploymentRatePercent: 0.9,
    employmentStabilizationRatePercent: DEFAULT_EMPLOYER_STABILIZATION_RATE * 100,
    employmentRatePercent: 1.15,
    industrialRatePercent: null,
  },
};
