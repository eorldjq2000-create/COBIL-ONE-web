export const INDUSTRY_AVG_MARGIN = 35;

/**
 * Gross margin verdict comparing latest value to industry average (35%).
 * - marginData: array of margin numbers (e.g. percentages)
 * - If empty, defaults to 0.
 */
export function marginVerdict(marginData: number[]): 'above' | 'below' {
  const last = marginData.length > 0 ? marginData[marginData.length - 1] : 0;
  return last >= INDUSTRY_AVG_MARGIN ? 'above' : 'below';
}

/**
 * Expense health evaluation based on fixed expense ratio.
 * - totalExpense <= 0: 'healthy' (division by zero guard)
 * - ratio < 60%: 'healthy'
 * - 60% <= ratio < 80%: 'warning'
 * - ratio >= 80%: 'critical'
 */
export function expenseHealth(totalExpense: number, fixedExpense: number): 'healthy' | 'warning' | 'critical' {
  if (totalExpense <= 0) {
    return 'healthy';
  }
  const ratio = (fixedExpense / totalExpense) * 100;
  if (ratio < 60) {
    return 'healthy';
  }
  if (ratio < 80) {
    return 'warning';
  }
  return 'critical';
}
