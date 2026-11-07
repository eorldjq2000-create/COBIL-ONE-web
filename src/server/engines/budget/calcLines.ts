import { HttpError } from '../../http/errors';
import { calculateBudget, checked, money, type BudgetLevel } from './calc';
import { collectActuals } from './calcActuals';
import type { AmountRow, BudgetData } from './types';

const ZERO = BigInt(0);
const bucket = (row: { account_id: string | null; dimension_id: string | null }) =>
  `${row.account_id ?? ''}:${row.dimension_id ?? ''}`;
const weight: Record<BudgetLevel, number> = { NONE: 0, NOTIFY: 1, WARN: 2, BLOCK: 3 };

export function calculateLines(data: BudgetData, requested: AmountRow[] = []) {
  const { period, controlMode } = data;
  const inPeriod = (row: AmountRow) => row.date >= period.starts_on && row.date <= period.ends_on;
  const actuals = collectActuals(data.sources).filter(inPeriod);
  const lineKeys = new Set(data.lines.map(bucket));
  if (lineKeys.size !== data.lines.length) {
    throw new HttpError(409, 'DUPLICATE_BUDGET_LINE', '같은 계정·부서·기간의 예산이 중복되었습니다');
  }
  if (actuals.some(row => !row.account_id && money(row.amount_krw) !== ZERO)) {
    throw new HttpError(409, 'UNMAPPED_SPENDING', '미분류 집행액의 예산 계정을 지정해 주세요');
  }
  if (requested.some(row => !inPeriod(row) || !row.account_id || !lineKeys.has(bucket(row)))) {
    throw new HttpError(409, 'NO_BUDGET_LINE', '경비의 계정·부서·기간에 맞는 예산이 필요합니다');
  }
  const totals = (rows: AmountRow[]) => {
    const result = new Map<string, bigint>();
    for (const row of rows) result.set(bucket(row), (result.get(bucket(row)) ?? ZERO) + money(row.amount_krw));
    return result;
  };
  const actualTotals = totals(actuals), requestTotals = totals(requested);
  const lines = data.lines.map(line => ({
    budget_line_id: line.id, account_id: line.account_id, dimension_id: line.dimension_id,
    ...calculateBudget({ allocated: line.amount_krw,
      actual: checked(actualTotals.get(bucket(line)) ?? ZERO).toString(),
      requested: checked(requestTotals.get(bucket(line)) ?? ZERO).toString(), controlMode }),
  }));
  const unbudgeted = actuals.filter(row => !lineKeys.has(bucket(row)));
  const total = (field: 'allocated_krw' | 'actual_krw' | 'requested_krw') =>
    checked(lines.reduce((sum, line) => sum + money(line[field]), ZERO)).toString();
  const summary = calculateBudget({ allocated: total('allocated_krw'), actual: total('actual_krw'),
    requested: total('requested_krw'), controlMode });
  // A pooled total cannot cancel an over-budget department/account's warning.
  summary.level = lines.reduce<BudgetLevel>((level, line) => weight[line.level] > weight[level] ? line.level : level, 'NONE');
  return {
    lines, summary, allowed: lines.every(line => line.level !== 'BLOCK'),
    unbudgeted_actual_krw: checked(unbudgeted.reduce((sum, row) => sum + money(row.amount_krw), ZERO)).toString(),
    unbudgeted_count: unbudgeted.length,
  };
}

export type BudgetCalculation = ReturnType<typeof calculateLines>;
