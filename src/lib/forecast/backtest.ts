import { MonthlyDemand, ForecastMethod, MethodEvaluation } from './types';
import { forecastMA, forecastWMA, forecastSES, forecastSeasonal } from './methods';

export const METHOD_LABELS: Record<ForecastMethod, string> = {
  MA: '이동평균(MA3)',
  WMA: '가중이동평균(WMA3)',
  SES: '단순지수평활(SES)',
  SEASONAL: '계절지수법',
  INSUFFICIENT_DATA: '데이터 부족',
};

export function calculateMAPE(actuals: number[], predicted: number[]): number | null {
  let sumApe = 0;
  let validCount = 0;

  for (let i = 0; i < actuals.length; i++) {
    const act = actuals[i];
    const pred = predicted[i];
    if (act === 0) {
      // 실적 0인 월은 0 나눗셈 방지를 위해 백테스트에서 제외 (SPEC 명시)
      continue;
    }
    const ape = Math.abs(act - pred) / act;
    sumApe += ape;
    validCount += 1;
  }

  if (validCount === 0) {
    return null;
  }
  return Math.round((sumApe / validCount) * 1000) / 10;
}

export function evaluateMethods(history: MonthlyDemand[], horizon = 3): MethodEvaluation[] {
  if (history.length < 3) return [];

  const methodsToTest: ForecastMethod[] = ['MA', 'WMA', 'SES'];
  if (history.length >= 12) {
    methodsToTest.push('SEASONAL');
  }

  const testCount = Math.min(6, history.length - 3);
  const evaluations: MethodEvaluation[] = [];

  for (const method of methodsToTest) {
    const actualList: number[] = [];
    const predList: number[] = [];

    for (let i = history.length - testCount; i < history.length; i++) {
      const train = history.slice(0, i);
      const actual = history[i].qty;
      let pred = 0;

      if (method === 'MA') {
        pred = forecastMA(train, 1)[0]?.qty ?? 0;
      } else if (method === 'WMA') {
        pred = forecastWMA(train, 1)[0]?.qty ?? 0;
      } else if (method === 'SES') {
        pred = forecastSES(train, 0.3, 1)[0]?.qty ?? 0;
      } else if (method === 'SEASONAL') {
        if (train.length >= 12) {
          pred = forecastSeasonal(train, 1)[0]?.qty ?? 0;
        } else {
          continue;
        }
      }

      actualList.push(actual);
      predList.push(pred);
    }

    const mape = calculateMAPE(actualList, predList);
    let finalForecast: ReturnType<typeof forecastMA> = [];
    if (method === 'MA') finalForecast = forecastMA(history, horizon);
    else if (method === 'WMA') finalForecast = forecastWMA(history, horizon);
    else if (method === 'SES') finalForecast = forecastSES(history, 0.3, horizon);
    else if (method === 'SEASONAL') finalForecast = forecastSeasonal(history, horizon);

    evaluations.push({
      method,
      methodName: METHOD_LABELS[method],
      mape,
      forecast: finalForecast,
    });
  }

  return evaluations;
}

export function selectBestMethod(evaluations: MethodEvaluation[]): MethodEvaluation | null {
  if (!evaluations.length) return null;

  const valid = evaluations.filter((e) => e.mape !== null);
  if (valid.length === 0) {
    return evaluations[0];
  }

  return valid.reduce((best, curr) => {
    if (curr.mape! < best.mape!) return curr;
    return best;
  }, valid[0]);
}
