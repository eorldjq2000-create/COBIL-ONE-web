import {
  getFiscalYearTrialBalance,
  evaluateYearCloseChecklist,
  buildClosingEntry,
  buildCarryforwardEntry,
  type YearClosePreview,
} from '@/lib/finance/yearClose';
import { loadYearCloseContext } from './yearCloseCommon';
import { type YearCloseQueryResult } from './types';

export async function queryYearCloseStatus(
  db: any,
  company_code: string,
  year: number
): Promise<YearCloseQueryResult> {
  const { range, entries, lockedMonths, fiscalYearDoc } = await loadYearCloseContext(
    db,
    company_code,
    year
  );

  const tb = getFiscalYearTrialBalance(entries, range);
  const checklist = evaluateYearCloseChecklist({ entries, lockedMonths, range, tb });

  let closingRes = null;
  let carryforwardRes = null;
  try {
    closingRes = buildClosingEntry(tb, { year, endDate: range.endDate });
  } catch {
    // 미리보기 실패 시 null 처리
  }

  if (closingRes) {
    try {
      carryforwardRes = buildCarryforwardEntry(tb, {
        nextYearStartDate: range.nextYearStartDate,
        netIncome: closingRes.netIncome,
      });
    } catch {
      // 차대 불일치 시 미리보기 실패
    }
  }

  const netIncome = closingRes ? closingRes.netIncome : 0;
  const preview: YearClosePreview = {
    year,
    netIncome,
    netIncomeType: netIncome > 0 ? 'PROFIT' : netIncome < 0 ? 'LOSS' : 'ZERO',
    revenues: closingRes ? closingRes.revenues : [],
    expenses: closingRes ? closingRes.expenses : [],
    carryforwardBalances: carryforwardRes
      ? carryforwardRes.lines.map((l) => ({
          code: l.account_code,
          name: l.account_name || l.account_code,
          category: '자산/부채/자본',
          amount: l.debit > 0 ? l.debit : l.credit,
          side: l.debit > 0 ? 'debit' : 'credit',
        }))
      : [],
    closingEntryLines: closingRes ? closingRes.entry.lines : [],
    carryforwardEntryLines: carryforwardRes ? carryforwardRes.lines : [],
  };

  const status = fiscalYearDoc?.status || 'OPEN';

  return {
    year,
    status,
    range,
    checklist,
    preview,
    doc: fiscalYearDoc,
  };
}
