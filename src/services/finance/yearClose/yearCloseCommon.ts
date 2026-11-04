import { type StatementRawEntry } from '@/lib/finance/statements';
import {
  resolveFiscalYearStartMonth,
  getFiscalYearRange,
  type FiscalYearDoc,
  type FiscalYearRange,
} from '@/lib/finance/yearClose';

export function parseYearParam(yearParam: unknown): number {
  const parsed = Number(yearParam);
  if (!Number.isInteger(parsed) || parsed < 1900 || parsed > 2100) {
    throw new Error('유효한 4자리 회계연도(YYYY)가 필요합니다.');
  }
  return parsed;
}

export interface YearCloseContextData {
  range: FiscalYearRange;
  entries: StatementRawEntry[];
  lockedMonths: Record<string, boolean>;
  fiscalYearDoc: FiscalYearDoc | null;
}

export async function loadYearCloseContext(
  db: any,
  company_code: string,
  year: number
): Promise<YearCloseContextData> {
  const companyRef = db.collection('Companies').doc(company_code);
  const [companySnap, accountingSnap, fiscalDocSnap] = await Promise.all([
    companyRef.get(),
    companyRef.collection('config').doc('accounting').get(),
    companyRef.collection('FiscalYears').doc(String(year)).get(),
  ]);

  const companyData = companySnap.exists ? companySnap.data() : null;
  const accountingConfig = accountingSnap.exists ? accountingSnap.data() : null;
  const startMonth = resolveFiscalYearStartMonth(companyData, accountingConfig);
  const range = getFiscalYearRange(year, startMonth);

  const [entriesSnap, ...lockSnaps] = await Promise.all([
    companyRef
      .collection('JournalEntries')
      .where('date', '<=', range.endDate)
      .select('date', 'status', 'lines', 'type', 'source', 'description', 'total_amount')
      .limit(20000)
      .get(),
    ...range.months.map((m) =>
      companyRef.collection('AccountingLocks').doc(m).get()
    ),
  ]);

  const entries: StatementRawEntry[] = (entriesSnap.docs || []).map((doc: any) => ({
    id: doc.id,
    ...doc.data(),
  }));

  const lockedMonths: Record<string, boolean> = {};
  range.months.forEach((m, idx) => {
    const snap = lockSnaps[idx];
    if (snap && snap.exists) {
      const d = snap.data() || {};
      lockedMonths[m] = Boolean(d.locked);
    } else {
      lockedMonths[m] = false;
    }
  });

  const fiscalYearDoc: FiscalYearDoc | null = fiscalDocSnap.exists
    ? (fiscalDocSnap.data() as FiscalYearDoc)
    : null;

  return {
    range,
    entries,
    lockedMonths,
    fiscalYearDoc,
  };
}
