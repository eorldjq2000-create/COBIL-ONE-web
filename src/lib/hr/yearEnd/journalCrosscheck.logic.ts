export interface JournalLineLike {
  account_code?: string;
  accountCode?: string;
  debit?: number | unknown;
  credit?: number | unknown;
  amount?: number | unknown;
  [key: string]: unknown;
}

export interface JournalEntryLike {
  lines?: readonly JournalLineLike[];
  source?: string;
  source_doc_id?: string;
  [key: string]: unknown;
}

export interface JournalCrosscheckResult {
  warning: 'JOURNAL_DIFF' | null;
  warnings: string[];
  diff: number;
  journalSum: number;
  payrollSum: number;
}

function parseNum(val: unknown): number {
  if (val === null || val === undefined) return 0;
  let num: number;
  if (typeof val === 'number') {
    num = val;
  } else if (typeof val === 'string') {
    const cleaned = val.replace(/,/g, '').trim();
    if (cleaned === '') return 0;
    num = Number(cleaned);
  } else {
    return 0;
  }
  return !Number.isFinite(num) ? 0 : Math.floor(num);
}

function sumPayrollDeductions(payrolls: unknown): number {
  if (typeof payrolls === 'number') return Math.max(0, Math.floor(payrolls));
  if (!Array.isArray(payrolls)) return 0;

  let sum = 0;
  for (const item of payrolls) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (p.annual && typeof p.annual === 'object') {
      const ann = p.annual as Record<string, unknown>;
      if (typeof ann.totalDeduction === 'number') {
        sum += ann.totalDeduction;
        continue;
      }
    }
    const rawDed = p.deduction ?? p.total_deductions ?? p.totalDeduction;
    if (rawDed !== undefined && rawDed !== null) {
      sum += parseNum(rawDed);
    } else {
      const ins =
        parseNum(p.national_pension ?? p.pension) +
        parseNum(p.health_insurance ?? p.health) +
        parseNum(p.long_term_care ?? p.ltc) +
        parseNum(p.employment_insurance ?? p.employment);
      const tax =
        parseNum(p.incomeTaxPaid ?? p.income_tax ?? p.incomeTax ?? p.paid_tax ?? p.paidTax) +
        parseNum(p.localTaxPaid ?? p.local_tax ?? p.localTax);
      sum += ins + tax;
    }
  }
  return Math.floor(sum);
}

function sumJournalAccount254(entries: readonly JournalEntryLike[]): number {
  let sum = 0;
  for (const entry of entries) {
    if (!entry || !Array.isArray(entry.lines)) continue;
    for (const line of entry.lines) {
      const code = String(line.account_code ?? line.accountCode ?? '').trim();
      if (code === '254') {
        const credit = parseNum(line.credit);
        const debit = parseNum(line.debit);
        if (credit > 0 || debit > 0) {
          sum += credit - debit;
        } else if (line.amount !== undefined) {
          sum += parseNum(line.amount);
        }
      }
    }
  }
  return Math.floor(sum);
}

export function journalCrosscheckDetailed(
  payrolls: unknown,
  journalEntries: unknown
): JournalCrosscheckResult | null {
  if (journalEntries === null || journalEntries === undefined) return null;
  if (Array.isArray(journalEntries) && journalEntries.length === 0) return null;

  const journalSum = typeof journalEntries === 'number'
    ? Math.max(0, Math.floor(journalEntries))
    : Array.isArray(journalEntries)
    ? sumJournalAccount254(journalEntries as JournalEntryLike[])
    : 0;

  const payrollSum = sumPayrollDeductions(payrolls);
  const diff = Math.abs(journalSum - payrollSum);
  const hasDiff = diff >= 1;
  const warning = hasDiff ? ('JOURNAL_DIFF' as const) : null;

  return {
    warning,
    warnings: warning ? [warning] : [],
    diff,
    journalSum,
    payrollSum,
  };
}

export function journalCrosscheck(
  payrolls: unknown,
  journalEntries: unknown
): 'JOURNAL_DIFF' | null {
  const result = journalCrosscheckDetailed(payrolls, journalEntries);
  if (!result) return null;
  return result.warning;
}

journalCrosscheck.detailed = journalCrosscheckDetailed;
