import type { ProjectProfitability } from './projectTypes';

export interface TimesheetCostItem {
  actual_hours?: number | null;
  hourly_rate?: number | null;
}

export interface OrderRevenueItem {
  total_amount?: number | null;
  amount?: number | null;
}

export interface JournalEntryCostItem {
  amount?: number | null;
  debit?: number | null;
}

export interface ProfitabilityInput {
  budget: number;
  orders?: OrderRevenueItem[];
  timesheets?: TimesheetCostItem[];
  journalEntries?: JournalEntryCostItem[];
  defaultHourlyRate?: number;
}

export const DEFAULT_HOURLY_RATE = 50000;

export function calculateProjectProfitability(
  input: ProfitabilityInput
): ProjectProfitability {
  const budget = typeof input.budget === 'number' && !isNaN(input.budget)
    ? Math.max(0, input.budget)
    : 0;

  // 1. 수주 매출액 집계
  const revenue = (input.orders || []).reduce((sum, order) => {
    const val = typeof order.total_amount === 'number'
      ? order.total_amount
      : typeof order.amount === 'number'
      ? order.amount
      : 0;
    return sum + (isNaN(val) ? 0 : Math.max(0, val));
  }, 0);

  // 2. WBS 노무 원가 집계 (공수 × 임률)
  const defaultRate = typeof input.defaultHourlyRate === 'number' && input.defaultHourlyRate >= 0
    ? input.defaultHourlyRate
    : DEFAULT_HOURLY_RATE;

  const labor_cost = (input.timesheets || []).reduce((sum, ts) => {
    const hours = typeof ts.actual_hours === 'number' && !isNaN(ts.actual_hours)
      ? Math.max(0, ts.actual_hours)
      : 0;
    const rate = typeof ts.hourly_rate === 'number' && !isNaN(ts.hourly_rate)
      ? Math.max(0, ts.hourly_rate)
      : defaultRate;
    return sum + Math.round(hours * rate);
  }, 0);

  // 3. 직접비 / 전표 경비 집계
  const direct_cost = (input.journalEntries || []).reduce((sum, entry) => {
    const val = typeof entry.amount === 'number'
      ? entry.amount
      : typeof entry.debit === 'number'
      ? entry.debit
      : 0;
    return sum + (isNaN(val) ? 0 : Math.max(0, val));
  }, 0);

  // 4. 총 원가 및 손익
  const total_cost = labor_cost + direct_cost;
  const profit = revenue - total_cost;

  // 5. 투입률(예산 집행률) 및 이익률
  const budget_execution_rate = budget > 0
    ? Math.round((total_cost / budget) * 100)
    : 0;

  const margin_rate = revenue > 0
    ? Math.round((profit / revenue) * 1000) / 10
    : 0;

  return {
    budget,
    revenue,
    labor_cost,
    direct_cost,
    total_cost,
    profit,
    margin_rate,
    budget_execution_rate,
  };
}
