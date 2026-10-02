import { normalizeUsageDate } from '@/lib/finance/usageDate';
import { toKstDateString } from '@/lib/kst';

export interface RawVatInvoice {
  id?: string;
  date?: unknown;
  type?: string | null;
  client?: string | null;
  supply_amount?: number | string | null;
  tax_amount?: number | string | null;
  status?: string | null;
  app_no?: string | null;
}

export interface VatLedgerRow {
  id: string;
  date: string;
  client: string;
  supply_amount: number;
  tax_amount: number;
  total_amount: number;
  app_no: string;
  status: string;
  isPendingHometax: boolean;
  statusText: string;
}

export interface VatLedgerTotals {
  count: number;
  supply_amount: number;
  tax_amount: number;
  total_amount: number;
}

export interface VatLedgerResult {
  from: string;
  to: string;
  sales: {
    rows: VatLedgerRow[];
    totals: VatLedgerTotals;
  };
  purchases: {
    rows: VatLedgerRow[];
    totals: VatLedgerTotals;
  };
  overallTotals: {
    salesTax: number;
    purchasesTax: number;
    netVatPayable: number;
  };
}

export function getDefaultQuarterRange(refDate?: Date | string): { from: string; to: string } {
  let dateStr: string;
  if (!refDate) {
    dateStr = toKstDateString();
  } else if (typeof refDate === 'string') {
    dateStr = normalizeUsageDate(refDate) || toKstDateString();
  } else {
    dateStr = toKstDateString(refDate);
  }

  const parts = dateStr.split('-');
  const year = parts[0] || '2026';
  const month = Number(parts[1] || '1');

  if (month >= 1 && month <= 3) {
    return { from: `${year}-01-01`, to: `${year}-03-31` };
  } else if (month >= 4 && month <= 6) {
    return { from: `${year}-04-01`, to: `${year}-06-30` };
  } else if (month >= 7 && month <= 9) {
    return { from: `${year}-07-01`, to: `${year}-09-30` };
  } else {
    return { from: `${year}-10-01`, to: `${year}-12-31` };
  }
}

export function buildVatLedger(
  invoices: RawVatInvoice[],
  period: { from: string; to: string }
): VatLedgerResult {
  const { from, to } = period;
  const salesRows: VatLedgerRow[] = [];
  const purchaseRows: VatLedgerRow[] = [];

  for (const inv of invoices) {
    const normDate = normalizeUsageDate(inv.date);
    if (!normDate) continue;
    if (normDate < from || normDate > to) continue;

    const rawType = String(inv.type || '').trim();
    const isSales = rawType === '매출' || rawType.toUpperCase() === 'SALES';

    const rawStatus = String(inv.status || '').trim();
    const isPendingHometax = rawStatus === 'ISSUE_PENDING';
    const statusText = isPendingHometax
      ? '국세청 미전송'
      : rawStatus === 'SUCCESS'
      ? '완료'
      : rawStatus || '-';

    const supplyAmount = Math.round(Number(inv.supply_amount) || 0);
    const taxAmount = Math.round(Number(inv.tax_amount) || 0);
    const totalAmount = supplyAmount + taxAmount;

    const row: VatLedgerRow = {
      id: String(inv.id || ''),
      date: normDate,
      client: String(inv.client || '').trim(),
      supply_amount: supplyAmount,
      tax_amount: taxAmount,
      total_amount: totalAmount,
      app_no: String(inv.app_no || '').trim(),
      status: rawStatus,
      isPendingHometax,
      statusText,
    };

    if (isSales) {
      salesRows.push(row);
    } else {
      purchaseRows.push(row);
    }
  }

  const sortFn = (a: VatLedgerRow, b: VatLedgerRow) => {
    const d = a.date.localeCompare(b.date);
    if (d !== 0) return d;
    return a.app_no.localeCompare(b.app_no);
  };

  salesRows.sort(sortFn);
  purchaseRows.sort(sortFn);

  const calcTotals = (rows: VatLedgerRow[]): VatLedgerTotals => {
    let supply_amount = 0;
    let tax_amount = 0;
    let total_amount = 0;
    for (const r of rows) {
      supply_amount += r.supply_amount;
      tax_amount += r.tax_amount;
      total_amount += r.total_amount;
    }
    return {
      count: rows.length,
      supply_amount,
      tax_amount,
      total_amount,
    };
  };

  const salesTotals = calcTotals(salesRows);
  const purchaseTotals = calcTotals(purchaseRows);

  return {
    from,
    to,
    sales: {
      rows: salesRows,
      totals: salesTotals,
    },
    purchases: {
      rows: purchaseRows,
      totals: purchaseTotals,
    },
    overallTotals: {
      salesTax: salesTotals.tax_amount,
      purchasesTax: purchaseTotals.tax_amount,
      netVatPayable: salesTotals.tax_amount - purchaseTotals.tax_amount,
    },
  };
}
