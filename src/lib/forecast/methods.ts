import { MonthlyDemand, ForecastPoint } from './types';

export function getFutureMonth(baseMonth: string, offset: number): string {
  const [yearStr, monthStr] = baseMonth.split('-');
  const y = parseInt(yearStr, 10);
  const m = parseInt(monthStr, 10);
  const date = new Date(Date.UTC(y, m - 1 + offset, 1));
  const nextY = date.getUTCFullYear();
  const nextM = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${nextY}-${nextM}`;
}

export function forecastMA(history: MonthlyDemand[], horizon = 3): ForecastPoint[] {
  if (history.length < 3) return [];
  const baseMonth = history[history.length - 1].month;
  const values = history.slice(-3).map((d) => d.qty);
  const result: ForecastPoint[] = [];

  for (let step = 1; step <= horizon; step++) {
    const predicted = (values[values.length - 1] + values[values.length - 2] + values[values.length - 3]) / 3;
    const rounded = Math.round(predicted);
    result.push({ month: getFutureMonth(baseMonth, step), qty: Math.max(0, rounded) });
    values.push(predicted);
  }
  return result;
}

export function forecastWMA(history: MonthlyDemand[], horizon = 3): ForecastPoint[] {
  if (history.length < 3) return [];
  const baseMonth = history[history.length - 1].month;
  const values = history.slice(-3).map((d) => d.qty);
  const result: ForecastPoint[] = [];

  for (let step = 1; step <= horizon; step++) {
    const vLast = values[values.length - 1];
    const vPrev = values[values.length - 2];
    const vPrev2 = values[values.length - 3];
    const predicted = 0.5 * vLast + 0.3 * vPrev + 0.2 * vPrev2;
    const rounded = Math.round(predicted);
    result.push({ month: getFutureMonth(baseMonth, step), qty: Math.max(0, rounded) });
    values.push(predicted);
  }
  return result;
}

export function forecastSES(history: MonthlyDemand[], alpha = 0.3, horizon = 3): ForecastPoint[] {
  if (history.length < 1) return [];
  const baseMonth = history[history.length - 1].month;
  let s = history[0].qty;
  for (let i = 1; i < history.length; i++) {
    s = alpha * history[i].qty + (1 - alpha) * s;
  }
  const rounded = Math.max(0, Math.round(s));
  const result: ForecastPoint[] = [];
  for (let step = 1; step <= horizon; step++) {
    result.push({ month: getFutureMonth(baseMonth, step), qty: rounded });
  }
  return result;
}

export function forecastSeasonal(history: MonthlyDemand[], horizon = 3): ForecastPoint[] {
  if (history.length < 12) return [];
  const baseMonth = history[history.length - 1].month;
  const monthSums = new Array(12).fill(0);
  const monthCounts = new Array(12).fill(0);
  let grandTotal = 0;

  for (const d of history) {
    const m = parseInt(d.month.split('-')[1], 10) - 1;
    monthSums[m] += d.qty;
    monthCounts[m] += 1;
    grandTotal += d.qty;
  }

  const grandAverage = grandTotal / history.length;
  const indices = monthSums.map((sum, idx) => {
    const count = monthCounts[idx];
    if (count === 0 || grandAverage === 0) return 1;
    return (sum / count) / grandAverage;
  });

  const recent12 = history.slice(-12);
  const recentBase = recent12.reduce((acc, d) => acc + d.qty, 0) / recent12.length;

  const result: ForecastPoint[] = [];
  for (let step = 1; step <= horizon; step++) {
    const nextMonthStr = getFutureMonth(baseMonth, step);
    const m = parseInt(nextMonthStr.split('-')[1], 10) - 1;
    const qty = Math.max(0, Math.round(recentBase * indices[m]));
    result.push({ month: nextMonthStr, qty });
  }
  return result;
}
