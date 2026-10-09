import type { FilingFormDef } from './forms/types';

export interface DailyWorkerInput {
  uid: string;
  name?: string;
  employee_name?: string;
}

export interface BuildDailyWorkRowsOptions {
  workers: DailyWorkerInput[];
  supplements?: Record<string, Record<string, unknown>>;
  period: string;
  excludedUids?: Set<string> | string[];
}

/**
 * 일용근로내용확인 서식 행 생성 (HF-2 D21)
 * 보충 입력(work_days, work_hours, monthly_wage)만으로 행을 구성하며, 기본값이나 이전 묶음 복사를 금지합니다.
 */
export function buildDailyWorkRows(
  form: FilingFormDef,
  options: BuildDailyWorkRowsOptions
): Array<Record<string, any>> {
  const excludedSet = new Set(options.excludedUids ?? []);
  const results: Array<Record<string, any>> = [];

  for (const worker of options.workers) {
    if (excludedSet.has(worker.uid)) {
      continue;
    }

    const supp = options.supplements?.[worker.uid] ?? {};
    const row: Record<string, any> = {
      uid: worker.uid,
    };

    for (const col of form.columns) {
      const key = col.key;
      if (col.source === 'RRN' || key === 'resident_no') {
        row[key] = '';
      } else if (key === 'employee_name') {
        row[key] = worker.employee_name ?? worker.name ?? '';
      } else if (key === 'period_month') {
        row[key] = options.period;
      } else if (supp[key] !== undefined) {
        row[key] = supp[key];
      } else {
        // 복사 및 임의 기본값 할당 금지 (D21)
        row[key] = '';
      }
    }

    results.push(row);
  }

  return results;
}
