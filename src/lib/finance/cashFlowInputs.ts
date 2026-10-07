import { toKstDateString, kstDateStringAfterDays } from '@/lib/kst';
import type { CashFlowInflow, CashFlowOutflow } from './cashFlowForecastEngine';

export interface RawBankAccount {
  balance?: number | string | null;
  is_deleted?: boolean;
  [key: string]: unknown;
}

export interface RawReceivable {
  type?: string;
  amount?: number | string | null;
  allocated_amount?: number | string | null;
  client_name?: string | null;
  occurred_at?: string | null;
  created_at?: string | null;
  [key: string]: unknown;
}

export interface RawPayable {
  type?: string;
  amount?: number | string | null;
  allocated_amount?: number | string | null;
  supplier_name?: string | null;
  client_name?: string | null;
  occurred_at?: string | null;
  created_at?: string | null;
  [key: string]: unknown;
}

export interface BuildCashFlowInputsParams {
  bankAccounts?: RawBankAccount[] | null;
  receivables?: RawReceivable[] | null;
  payables?: RawPayable[] | null;
  today?: string;
  arDays?: number;
  apDays?: number;
}

export interface CashFlowCounts {
  bankAccounts: number;
  receivables: number;
  payables: number;
  unappliedArCredits: number;
  unappliedApCredits: number;
}

export interface CashFlowInputsResult {
  initialCashBalance: number;
  initialCashMissing: boolean;
  inflows: CashFlowInflow[];
  outflows: CashFlowOutflow[];
  overdueInflow: number;
  overdueOutflow: number;
  counts: CashFlowCounts;
}

function addDaysToDateString(baseDate: string, days: number): string {
  const parts = baseDate.slice(0, 10).split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => !isNaN(n))) {
    const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 3, 0, 0));
    return kstDateStringAfterDays(days, d);
  }
  return kstDateStringAfterDays(days);
}

export function buildCashFlowInputs(params: BuildCashFlowInputsParams): CashFlowInputsResult {
  const {
    bankAccounts = [],
    receivables = [],
    payables = [],
    today = toKstDateString(),
    arDays = 30,
    apDays = 30,
  } = params;

  // 1. 은행 계좌 합산 (is_deleted === true 제외, balance 유한수만)
  const validBankAccounts = (bankAccounts || []).filter((acc) => !acc.is_deleted);
  const initialCashMissing = validBankAccounts.length === 0;
  const initialCashBalance = validBankAccounts.reduce((sum, acc) => {
    const b = Number(acc.balance);
    return Number.isFinite(b) ? sum + b : sum;
  }, 0);

  // 2. AR (매출채권)
  const inflows: CashFlowInflow[] = [];
  let overdueInflow = 0;
  let unappliedArCredits = 0;

  for (const item of receivables || []) {
    const rawType = String(item.type || '').trim();
    const rawAmount = Number(item.amount || 0);
    const abs = Math.abs(Math.round(rawAmount));
    const allocated = Math.max(0, Math.round(Number(item.allocated_amount || 0)));
    const remaining = Math.max(0, abs - allocated);

    if (rawType === 'SALE') {
      if (remaining > 0) {
        const customerName = String(item.client_name || '').trim() || '기타';
        const rawDate = item.occurred_at ? String(item.occurred_at) : (item.created_at ? String(item.created_at) : '');
        const occurredDate = rawDate.trim().slice(0, 10);
        const baseDate = /^\d{4}-\d{2}-\d{2}$/.test(occurredDate) ? occurredDate : today;
        let dueDate = addDaysToDateString(baseDate, arDays);

        if (dueDate < today) {
          overdueInflow += remaining;
          dueDate = today;
        }

        inflows.push({
          dueDate,
          amount: remaining,
          customerName,
        });
      }
    } else if (rawType === 'COLLECTION' || rawType === 'RETURN') {
      if (remaining > 0) {
        unappliedArCredits++;
      }
    }
  }

  // 3. AP (매입채무)
  const outflows: CashFlowOutflow[] = [];
  let overdueOutflow = 0;
  let unappliedApCredits = 0;

  for (const item of payables || []) {
    const rawType = String(item.type || '').trim();
    const rawAmount = Number(item.amount || 0);
    const abs = Math.abs(Math.round(rawAmount));
    const allocated = Math.max(0, Math.round(Number(item.allocated_amount || 0)));
    const remaining = Math.max(0, abs - allocated);

    if (rawType === 'PURCHASE') {
      if (remaining > 0) {
        const vendorName = String(item.supplier_name ?? item.client_name ?? '').trim() || '기타';
        const rawDate = item.occurred_at ? String(item.occurred_at) : (item.created_at ? String(item.created_at) : '');
        const occurredDate = rawDate.trim().slice(0, 10);
        const baseDate = /^\d{4}-\d{2}-\d{2}$/.test(occurredDate) ? occurredDate : today;
        let dueDate = addDaysToDateString(baseDate, apDays);

        if (dueDate < today) {
          overdueOutflow += remaining;
          dueDate = today;
        }

        outflows.push({
          dueDate,
          amount: remaining,
          vendorName,
          category: 'PURCHASE',
        });
      }
    } else if (rawType === 'PAYMENT' || rawType === 'RETURN') {
      if (remaining > 0) {
        unappliedApCredits++;
      }
    }
  }

  const counts: CashFlowCounts = {
    bankAccounts: validBankAccounts.length,
    receivables: (receivables || []).length,
    payables: (payables || []).length,
    unappliedArCredits,
    unappliedApCredits,
  };

  return {
    initialCashBalance,
    initialCashMissing,
    inflows,
    outflows,
    overdueInflow,
    overdueOutflow,
    counts,
  };
}
