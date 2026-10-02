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
  const { currentUser } = useAuth();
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
        const token = await currentUser?.getIdToken();
        const headers: Record<string, string> = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const res = await fetch(`/api/finance/statements?from=${fromDate}&to=${toDate}`, {
          headers,
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }

        const json: FinancialStatementsData = await res.json();
        setData(json);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '데이터 조회 실패';
        setError(msg);
      } finally {
        setIsLoading(false);
      }
    },
    [currentUser, from, to]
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
