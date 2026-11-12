import { formatKstDate } from '@/lib/kst';

export type StatementPayment = {
  id?: string;
  provider_payment_id?: string;
  amount_krw?: number | string;
  amount?: number;
  paid_at?: string | null;
  status?: string;
  created_at?: string;
};

export const STATEMENT_STATUSES = ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'];
export const TOTAL_STATUSES = ['PAID', 'PARTIALLY_REFUNDED'];
export const PAGE_SIZE = 200;
export const MAX_PAGES = 10;

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export async function fetchAllPayments<T>(
  fetchPage: (offset: number) => Promise<T[]>
): Promise<{ rows: T[]; truncated: boolean }> {
  const rows: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const pageRows = await fetchPage(page * PAGE_SIZE);
    rows.push(...pageRows);
    if (pageRows.length < PAGE_SIZE) {
      return { rows, truncated: false };
    }
  }
  return { rows, truncated: true };
}

export function isValidPeriod(from: string, to: string): boolean {
  if (!DATE_REGEX.test(from) || !DATE_REGEX.test(to)) return false;
  return from <= to;
}

export function selectStatementRows<T extends StatementPayment>(
  rows: T[],
  from: string,
  to: string
): T[] {
  return rows
    .filter((r) => {
      if (!r.status || !STATEMENT_STATUSES.includes(r.status)) return false;
      const kstDate = formatKstDate(r.paid_at || r.created_at, 'iso');
      return kstDate >= from && kstDate <= to;
    })
    .sort((a, b) => {
      const timeA = new Date(a.paid_at || a.created_at || 0).getTime();
      const timeB = new Date(b.paid_at || b.created_at || 0).getTime();
      if (timeA !== timeB) return timeA - timeB;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
}

export function summarizeStatement(rows: StatementPayment[]): {
  count: number;
  totalCount: number;
  totalKrw: number;
  supplyKrw: number;
  vatKrw: number;
} {
  let totalKrw = 0;
  let totalCount = 0;
  for (const r of rows) {
    if (r.status && TOTAL_STATUSES.includes(r.status)) {
      totalCount++;
      totalKrw += Number(r.amount_krw ?? r.amount ?? 0);
    }
  }
  const supplyKrw = Math.round(totalKrw / 1.1);
  const vatKrw = totalKrw - supplyKrw;
  return { count: rows.length, totalCount, totalKrw, supplyKrw, vatKrw };
}
