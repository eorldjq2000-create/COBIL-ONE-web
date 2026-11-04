import {
  getStatutoryRates as getLegacyStatutoryRates,
  DEFAULT_EMPLOYER_STABILIZATION_RATE,
} from '@/lib/payroll/statutoryRates';
import { EMPLOYER_RATES_2026 } from '@/lib/hr/insurance/employerRates2026';
import { TAX_TABLE_2026 } from '@/lib/hr/yearEnd/taxTable2026';
import taxTableData from '@/lib/payroll/incomeTaxTable.2024-02-29.json';
import type { StatutoryKind } from './types';

const BASE_10M_ROW = [
  1507400, 1431570, 1200840, 1170840, 1140840, 1110840, 1080840, 1050840,
  1020840, 990840, 960840,
];

export function getBundledFallback(kind: StatutoryKind, date?: Date | string | null): any {
  const legacy = getLegacyStatutoryRates(date);

  switch (kind) {
    case 'nps':
      return {
        pensionRate: legacy.pensionRate,
        pensionCap: legacy.pensionCap,
        pensionFloor: legacy.pensionFloor,
        employerRate: EMPLOYER_RATES_2026.rates.pensionRatePercent / 100,
      };
    case 'nhis':
      return {
        healthRate: legacy.healthRate,
        longTermCareRate: legacy.longTermCareRate,
        employerHealthRate: EMPLOYER_RATES_2026.rates.healthRatePercent / 100,
        employerLtcRate: EMPLOYER_RATES_2026.rates.longTermCareRatePercent / 100,
      };
    case 'ei':
      return {
        workerRate: legacy.employmentRate,
        employerUnemploymentRate: EMPLOYER_RATES_2026.rates.employmentUnemploymentRatePercent / 100,
        employerStabilizationRate: DEFAULT_EMPLOYER_STABILIZATION_RATE,
        employerTotalRate: EMPLOYER_RATES_2026.rates.employmentRatePercent / 100,
      };
    case 'ica':
      return {
        defaultRate: null,
      };
    case 'min_wage':
      return {
        hourlyWage: 10030, // 2025/2026년 기준 기본값
      };
    case 'income_tax_table':
      return {
        tableRows: (taxTableData as { rows: [number, number, number[]][] }).rows,
        base10mRow: BASE_10M_ROW,
      };
    case 'year_end':
      return TAX_TABLE_2026;
    default:
      return null;
  }
}
