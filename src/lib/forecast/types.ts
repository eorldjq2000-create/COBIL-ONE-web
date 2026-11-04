export type ForecastMethod = 'MA' | 'WMA' | 'SES' | 'SEASONAL' | 'INSUFFICIENT_DATA';

export interface MonthlyDemand {
  month: string; // YYYY-MM
  qty: number;
}

export interface ForecastPoint {
  month: string; // YYYY-MM
  qty: number;
}

export interface MethodEvaluation {
  method: ForecastMethod;
  methodName: string;
  mape: number | null;
  forecast: ForecastPoint[];
}

export interface ItemForecastResult {
  itemId: string;
  itemName: string;
  selectedMethod: ForecastMethod;
  methodName: string;
  mape: number | null;
  historyMonths: number;
  history: MonthlyDemand[];
  forecast: ForecastPoint[];
  status: 'OK' | 'INSUFFICIENT_DATA';
  reason?: string;
}

export interface ForecastRunSnapshot {
  targetMonth: string; // YYYY-MM
  generatedAt: string; // ISO
  createdBy: string;
  items: ItemForecastResult[];
}
