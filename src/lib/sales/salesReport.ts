import type { NormalizedSalesOrder } from './salesAggregation';

export interface SalesReportOrderInput extends NormalizedSalesOrder {
  kstDate?: string;
}

export interface MonthReport {
  month: string;
  amount: number;
  count: number;
}

export interface ClientReport {
  name: string;
  amount: number;
  count: number;
}

export interface SalesReportResult {
  byMonth: MonthReport[];
  topClients: ClientReport[];
  statusCounts: Record<string, number>;
  total: {
    amount: number;
    count: number;
  };
}

export type DateRangeErrorCode =
  | 'INVALID_FORMAT'
  | 'INVALID_DATE'
  | 'START_AFTER_END'
  | 'RANGE_EXCEEDED';

export interface ValidateRangeResult {
  valid: boolean;
  code?: DateRangeErrorCode;
  error?: string;
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateParts(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function validateRange(from: string, to: string): ValidateRangeResult {
  if (!from || !to || !DATE_REGEX.test(from) || !DATE_REGEX.test(to)) {
    return { valid: false, code: 'INVALID_FORMAT', error: '날짜 형식이 올바르지 않습니다.' };
  }
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);

  if (!isValidDateParts(fy, fm, fd) || !isValidDateParts(ty, tm, td)) {
    return { valid: false, code: 'INVALID_DATE', error: '존재하지 않는 날짜입니다.' };
  }

  if (from > to) {
    return { valid: false, code: 'START_AFTER_END', error: '시작일이 종료일보다 늦을 수 없습니다.' };
  }

  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  const diffDays = Math.round((toUtc - fromUtc) / 86400000) + 1;
  if (diffDays > 366) {
    return { valid: false, code: 'RANGE_EXCEEDED', error: '조회 기간은 최대 366일까지 가능합니다.' };
  }

  return { valid: true };
}

export function buildSalesReport(
  orders: SalesReportOrderInput[],
  range: { from: string; to: string }
): SalesReportResult {
  const [fy, fm] = range.from.split('-').map(Number);
  const [ty, tm] = range.to.split('-').map(Number);

  const monthMap = new Map<string, MonthReport>();
  let curY = fy;
  let curM = fm;
  while (curY < ty || (curY === ty && curM <= tm)) {
    const monthKey = `${curY}-${String(curM).padStart(2, '0')}`;
    monthMap.set(monthKey, { month: monthKey, amount: 0, count: 0 });
    curM++;
    if (curM > 12) {
      curM = 1;
      curY++;
    }
  }

  const clientMap = new Map<string, ClientReport>();
  const statusCounts: Record<string, number> = {};
  let totalAmount = 0;
  let totalCount = 0;

  for (const order of orders) {
    const rawStatus = order.rawStatus || 'UNKNOWN';
    statusCounts[rawStatus] = (statusCounts[rawStatus] || 0) + 1;

    if (!order.isEligible) {
      continue;
    }

    const amt = Math.round(Number(order.amount) || 0);
    if (!Number.isSafeInteger(amt)) {
      throw new Error('Amount is not a safe integer');
    }

    totalAmount += amt;
    if (!Number.isSafeInteger(totalAmount)) {
      throw new Error('Total amount overflow');
    }
    totalCount += 1;

    if (order.kstDate) {
      const monthKey = order.kstDate.slice(0, 7);
      const mItem = monthMap.get(monthKey);
      if (mItem) {
        mItem.amount += amt;
        if (!Number.isSafeInteger(mItem.amount)) {
          throw new Error('Month amount overflow');
        }
        mItem.count += 1;
      }
    }

    const clientName = order.clientName || '기타';
    let cItem = clientMap.get(clientName);
    if (!cItem) {
      cItem = { name: clientName, amount: 0, count: 0 };
      clientMap.set(clientName, cItem);
    }
    cItem.amount += amt;
    if (!Number.isSafeInteger(cItem.amount)) {
      throw new Error('Client amount overflow');
    }
    cItem.count += 1;
  }

  const byMonth = Array.from(monthMap.values());
  const topClients = Array.from(clientMap.values())
    .sort((a, b) => {
      if (b.amount !== a.amount) {
        return b.amount - a.amount;
      }
      return a.name.localeCompare(b.name, 'ko-KR');
    })
    .slice(0, 20);

  return {
    byMonth,
    topClients,
    statusCounts,
    total: {
      amount: totalAmount,
      count: totalCount,
    },
  };
}
