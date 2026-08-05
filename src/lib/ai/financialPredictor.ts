/**
 * AI Financial & Cost Burnout Predictive Analytics Engine
 */

export interface ExpenseRecord {
  amount: number;
  category?: string;
  created_at?: any;
}

export interface SalesOrderRecord {
  total_amount: number;
  status?: string;
  created_at?: any;
}

export interface FinancialPredictionResult {
  totalRevenue: number;
  totalExpense: number;
  predictedProfit: number;
  burnRatePercentage: number;
  bepStatus: 'SAFETY' | 'WARNING' | 'CRITICAL';
  recommendation: string;
}

export function calculateFinancialPrediction(
  sales: SalesOrderRecord[],
  expenses: ExpenseRecord[],
  monthlyBudget: number = 50000000
): FinancialPredictionResult {
  const totalRevenue = sales.reduce((sum, item) => sum + (item.total_amount || 0), 0);
  const totalExpense = expenses.reduce((sum, item) => sum + (item.amount || 0), 0);
  
  const currentProfit = totalRevenue - totalExpense;
  const burnRatePercentage = monthlyBudget > 0 ? Math.min(100, Math.round((totalExpense / monthlyBudget) * 100)) : 0;

  // Simple Linear Trend Multiplier for Month-End Forecast
  const daysInMonth = 30;
  const currentDay = Math.max(1, new Date().getDate());
  const dayMultiplier = daysInMonth / currentDay;

  const forecastedRevenue = Math.round(totalRevenue * dayMultiplier);
  const forecastedExpense = Math.round(totalExpense * dayMultiplier);
  const predictedProfit = forecastedRevenue - forecastedExpense;

  let bepStatus: 'SAFETY' | 'WARNING' | 'CRITICAL' = 'SAFETY';
  let recommendation = "현재 예산 소진율 및 손익 구조가 안정적인 상태입니다.";

  if (burnRatePercentage > 85 || predictedProfit < 0) {
    bepStatus = 'CRITICAL';
    recommendation = "손익분기점(BEP) 하회 경고: 당월 경비 소진 속도가 빨라 긴축 지출이 필요합니다.";
  } else if (burnRatePercentage > 65) {
    bepStatus = 'WARNING';
    recommendation = "예산 소진율 65% 초과: 법인카드 및 불필요한 출장 경비 모니터링을 권장합니다.";
  }

  return {
    totalRevenue,
    totalExpense,
    predictedProfit,
    burnRatePercentage,
    bepStatus,
    recommendation,
  };
}
