import type { FilingFormDef } from './forms/types';
import type { EmployeeYearlyAggregate } from '../yearEnd/aggregate.logic';

export interface BuildWageTotalRowsOptions {
  aggregates: EmployeeYearlyAggregate[] | Record<string, EmployeeYearlyAggregate>;
  ledgerTotals?: Record<string, number> | Map<string, number>;
  period: number | string;
  supplements?: Record<string, Record<string, unknown>>;
  excludedUids?: Set<string> | string[];
}

/**
 * 보수총액신고 서식 행 생성 (HF-2 §10-7, D9)
 * aggregate() 결과의 annual.gross 를 annual_wage_total, monthsCount 를 months_worked 로 매핑합니다.
 */
export function buildWageTotalRows(
  form: FilingFormDef,
  options: BuildWageTotalRowsOptions
): Array<Record<string, any>> {
  const excludedSet = new Set(options.excludedUids ?? []);
  const list: EmployeeYearlyAggregate[] = Array.isArray(options.aggregates)
    ? options.aggregates
    : Object.values(options.aggregates);

  const results: Array<Record<string, any>> = [];

  for (const agg of list) {
    if (excludedSet.has(agg.uid)) {
      continue;
    }

    const supp = options.supplements?.[agg.uid] ?? {};
    const row: Record<string, any> = {
      uid: agg.uid,
    };

    for (const col of form.columns) {
      const key = col.key;
      if (col.source === 'RRN' || key === 'resident_no') {
        row[key] = '';
      } else if (supp[key] !== undefined) {
        row[key] = supp[key];
      } else if (key === 'employee_name') {
        row[key] = agg.employee_name;
      } else if (key === 'period_year') {
        row[key] = String(options.period);
      } else if (key === 'annual_wage_total') {
        row[key] = agg.annual?.gross ?? 0;
      } else if (key === 'months_worked') {
        row[key] = agg.monthsCount ?? 0;
      } else {
        row[key] = (agg as Record<string, any>)[key] ?? '';
      }
    }

    results.push(row);
  }

  return results;
}
