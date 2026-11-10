import { useState, useEffect, useCallback } from 'react';
import { toKstDateString } from '@/lib/kst';
import { useAuth } from '@/contexts/AuthContext';
import {
  TrialBalanceRow,
  TrialBalanceTotals,
  StatementWarnings,
  IncomeStatementResult,
  BalanceSheetResult,
} from '@/lib/finance/statements';

export interface FinancialStatementsData {
  trialBalance: {
    rows: TrialBalanceRow[];
    totals: TrialBalanceTotals;
    balanced: boolean;
  };
  incomeStatement: IncomeStatementResult;
  balanceSheet: BalanceSheetResult;
  warnings: StatementWarnings;
  truncated: boolean;
}

export function useFinancialStatements() {
  const { currentUser, appUser } = useAuth();
  const today = toKstDateString();
  const year = today.slice(0, 4);

  const [from, setFrom] = useState(`${year}-01-01`);
  const [to, setTo] = useState(today);
  const [data, setData] = useState<FinancialStatementsData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchStatements = useCallback(
    async (fromDate = from, toDate = to) => {
      setIsLoading(true);
      setError(null);
      try {
        const companyCode = appUser?.company_code;
        const token = await currentUser?.getIdToken();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;
        if (companyCode) headers['x-company-id'] = companyCode;

        const [tbRes, isRes, bsRes] = await Promise.all([
          fetch(`/api/v2/finance/statements?type=TRIAL_BALANCE&from=${fromDate}&to=${toDate}`, { headers }),
          fetch(`/api/v2/finance/statements?type=INCOME_STATEMENT&from=${fromDate}&to=${toDate}`, { headers }),
          fetch(`/api/v2/finance/statements?type=BALANCE_SHEET&from=${fromDate}&to=${toDate}`, { headers }),
        ]);

        if (!tbRes.ok && !isRes.ok && !bsRes.ok) {
          throw new Error('재무제표 데이터 조회 실패');
        }

        const tbJson = tbRes.ok ? await tbRes.json() : null;
        const isJson = isRes.ok ? await isRes.json() : null;
        const bsJson = bsRes.ok ? await bsRes.json() : null;

        const trialBalanceRows: TrialBalanceRow[] = (tbJson?.rows || []).map((r: any) => ({
          code: r.code,
          name: r.name,
          category: '미분류',
          openingDebit: Number(r.opening_debit) || 0,
          openingCredit: Number(r.opening_credit) || 0,
          periodDebit: Number(r.period_debit) || 0,
          periodCredit: Number(r.period_credit) || 0,
          closingBalance: Number(r.closing_debit || 0) - Number(r.closing_credit || 0),
        }));

        const trialBalanceTotals: TrialBalanceTotals = {
          openingDebit: Number(tbJson?.totals?.opening_debit) || 0,
          openingCredit: Number(tbJson?.totals?.opening_credit) || 0,
          periodDebit: Number(tbJson?.totals?.period_debit) || 0,
          periodCredit: Number(tbJson?.totals?.period_credit) || 0,
          closingDebit: Number(tbJson?.totals?.closing_debit) || 0,
          closingCredit: Number(tbJson?.totals?.closing_credit) || 0,
        };

        const incomeStatement: IncomeStatementResult = {
          revenues: (isJson?.revenues || []).map((i: any) => ({
            code: i.code,
            name: i.name,
            category: '수익',
            amount: Number(i.amount) || 0,
          })),
          expenses: (isJson?.expenses || []).map((i: any) => ({
            code: i.code,
            name: i.name,
            category: '비용',
            amount: Number(i.amount) || 0,
          })),
          totalRevenue: Number(isJson?.total_revenue) || 0,
          totalExpense: Number(isJson?.total_expense) || 0,
          netIncome: Number(isJson?.net_income) || 0,
        };

        const totalAssets = Number(bsJson?.total_assets) || 0;
        const totalLiabilities = Number(bsJson?.total_liabilities) || 0;
        const totalEquity = Number(bsJson?.total_equity) || 0;
        const retainedEarnings = incomeStatement.netIncome;
        const totalLiabilitiesAndEquity = totalLiabilities + totalEquity + retainedEarnings;

        const balanceSheet: BalanceSheetResult = {
          assets: (bsJson?.sections?.assets || []).map((i: any) => ({
            code: i.code,
            name: i.name,
            category: '자산',
            amount: Number(i.balance) || 0,
          })),
          liabilities: (bsJson?.sections?.liabilities || []).map((i: any) => ({
            code: i.code,
            name: i.name,
            category: '부채',
            amount: Number(i.balance) || 0,
          })),
          equity: (bsJson?.sections?.equity || []).map((i: any) => ({
            code: i.code,
            name: i.name,
            category: '자본',
            amount: Number(i.balance) || 0,
          })),
          retainedEarnings,
          totalAssets,
          totalLiabilities,
          totalEquity,
          totalLiabilitiesAndEquity,
          balanced: totalAssets === totalLiabilitiesAndEquity,
        };

        setData({
          trialBalance: {
            rows: trialBalanceRows,
            totals: trialBalanceTotals,
            balanced: Boolean(tbJson?.balanced ?? (trialBalanceTotals.closingDebit === trialBalanceTotals.closingCredit)),
          },
          incomeStatement,
          balanceSheet,
          warnings: { unknownAccounts: [], skippedNoLines: 0 },
          truncated: false,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '데이터 조회 실패';
        setError(msg);
      } finally {
        setIsLoading(false);
      }
    },
    [currentUser, appUser, from, to]
  );

  useEffect(() => {
    fetchStatements(from, to);
  }, [fetchStatements]);

  return {
    from,
    setFrom,
    to,
    setTo,
    data,
    isLoading,
    error,
    refetch: fetchStatements,
  };
}
