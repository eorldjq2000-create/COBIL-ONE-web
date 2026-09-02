import { toKstDateString } from '../kst';

export interface CashFlowInflow {
  dueDate: string; // YYYY-MM-DD
  amount: number;
  customerName: string;
}

export interface CashFlowOutflow {
  dueDate: string; // YYYY-MM-DD
  amount: number;
  vendorName: string;
  category: 'PURCHASE' | 'PAYROLL' | 'RENT' | 'TAX' | 'OTHER';
}

export interface CashFlowForecastInput {
  initialCashBalance: number;
  inflows: CashFlowInflow[];
  outflows: CashFlowOutflow[];
  daysAhead?: number; // 기본 90일
}

export interface DailyCashProjection {
  dayIndex: number;
  date: string;
  inflow: number;
  outflow: number;
  netChange: number;
  closingBalance: number;
}

export interface CashFlowForecastResult {
  initialCash: number;
  days30Balance: number;
  days60Balance: number;
  days90Balance: number;
  minProjectedBalance: number;
  minBalanceDate: string;
  isShortageRisk: boolean;
  shortageAmount: number;
  dailyProjections: DailyCashProjection[];
  summary: string;
}

/**
 * 30/60/90일 현금흐름(Cash Flow) 유동성 워터폴 예측 엔진
 */
export function forecastCashFlow(input: CashFlowForecastInput): CashFlowForecastResult {
  const { initialCashBalance, inflows = [], outflows = [], daysAhead = 90 } = input;

  let currentBalance = initialCashBalance;
  let minProjectedBalance = initialCashBalance;
  let minBalanceDate = toKstDateString();

  const dailyProjections: DailyCashProjection[] = [];

  const today = new Date();

  for (let i = 1; i <= daysAhead; i++) {
    const targetDate = new Date(today.getTime() + (i * 24 * 60 * 60 * 1000));
    const dateStr = targetDate.toISOString().split('T')[0];

    // 해당 일자 인입/지출 집계
    const dayInflow = inflows
      .filter(item => item.dueDate === dateStr)
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);

    const dayOutflow = outflows
      .filter(item => item.dueDate === dateStr)
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);

    const netChange = dayInflow - dayOutflow;
    currentBalance += netChange;

    if (currentBalance < minProjectedBalance) {
      minProjectedBalance = currentBalance;
      minBalanceDate = dateStr;
    }

    dailyProjections.push({
      dayIndex: i,
      date: dateStr,
      inflow: dayInflow,
      outflow: dayOutflow,
      netChange,
      closingBalance: currentBalance,
    });
  }

  const days30Balance = dailyProjections[29]?.closingBalance ?? currentBalance;
  const days60Balance = dailyProjections[59]?.closingBalance ?? currentBalance;
  const days90Balance = dailyProjections[89]?.closingBalance ?? currentBalance;

  const isShortageRisk = minProjectedBalance < 0;
  const shortageAmount = isShortageRisk ? Math.abs(minProjectedBalance) : 0;

  let summary = '향후 90일간 안정적인 유동성(잉여 현금)을 유지할 것으로 전망됩니다.';
  if (isShortageRisk) {
    summary = `유동성 경고: ${minBalanceDate} 경 최대 ${shortageAmount.toLocaleString()}원의 일시적 현금 부족 위험이 감지되었습니다. 사전 자금 조달 또는 지급일 조율이 필요합니다.`;
  }

  return {
    initialCash: initialCashBalance,
    days30Balance,
    days60Balance,
    days90Balance,
    minProjectedBalance,
    minBalanceDate,
    isShortageRisk,
    shortageAmount,
    dailyProjections: dailyProjections.filter((_, idx) => idx % 5 === 0 || idx === 29 || idx === 59 || idx === 89), // 5일 단위 샘플링
    summary,
  };
}
