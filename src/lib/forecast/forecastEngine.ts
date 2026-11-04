import { MonthlyDemand, ItemForecastResult, ForecastRunSnapshot } from './types';
import { evaluateMethods, selectBestMethod, METHOD_LABELS } from './backtest';

export interface ItemDemandInput {
  itemId: string;
  itemName: string;
  history: MonthlyDemand[];
}

export function runItemForecast(input: ItemDemandInput, horizon = 3): ItemForecastResult {
  const { itemId, itemName, history } = input;
  const sortedHistory = [...history].sort((a, b) => a.month.localeCompare(b.month));

  if (sortedHistory.length < 3) {
    return {
      itemId,
      itemName,
      selectedMethod: 'INSUFFICIENT_DATA',
      methodName: METHOD_LABELS.INSUFFICIENT_DATA,
      mape: null,
      historyMonths: sortedHistory.length,
      history: sortedHistory,
      forecast: [],
      status: 'INSUFFICIENT_DATA',
      reason: '3개월 이상 수주 이력 필요',
    };
  }

  const evaluations = evaluateMethods(sortedHistory, horizon);
  const best = selectBestMethod(evaluations);

  if (!best) {
    return {
      itemId,
      itemName,
      selectedMethod: 'INSUFFICIENT_DATA',
      methodName: METHOD_LABELS.INSUFFICIENT_DATA,
      mape: null,
      historyMonths: sortedHistory.length,
      history: sortedHistory,
      forecast: [],
      status: 'INSUFFICIENT_DATA',
      reason: '예측 계산 불가',
    };
  }

  return {
    itemId,
    itemName,
    selectedMethod: best.method,
    methodName: best.methodName,
    mape: best.mape,
    historyMonths: sortedHistory.length,
    history: sortedHistory,
    forecast: best.forecast,
    status: 'OK',
  };
}

export function buildForecastSnapshot(
  items: ItemDemandInput[],
  targetMonth: string,
  createdBy: string,
  horizon = 3
): ForecastRunSnapshot {
  const results = items.map((item) => runItemForecast(item, horizon));
  return {
    targetMonth,
    generatedAt: new Date().toISOString(),
    createdBy,
    items: results,
  };
}
