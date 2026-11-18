import { useState, useEffect, useCallback } from 'react';
import { toKstDateString } from '@/lib/kst';
import type { SalesReportResult } from '@/lib/sales/salesReport';
import { toBranchesParam } from '@/components/common/branchMultiSelect.logic';
import { v2AuthFetch } from '@/lib/v2/authFetch';

export interface SalesReportResponse extends SalesReportResult {
  from: string;
  to: string;
  truncated: boolean;
}

export function useSalesReport(initialBranches: string[] = []) {
  const getInitialRange = () => {
    const today = toKstDateString(new Date());
    const startOfMonth = `${today.slice(0, 7)}-01`;
    return { from: startOfMonth, to: today };
  };

  const [range, setRange] = useState(getInitialRange);
  const [branches, setBranches] = useState<string[]>(initialBranches);
  const [data, setData] = useState<SalesReportResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [isForbidden, setIsForbidden] = useState(false);

  const fetchData = useCallback(async (f: string, t: string, b: string[]) => {
    setLoading(true);
    setError(null);
    setErrorCode(null);
    try {
      const branchParam = toBranchesParam(b);
      const branchQuery = branchParam ? `&branch_id=${encodeURIComponent(branchParam)}` : '';
      const res = await v2AuthFetch(`/api/v2/sales/summary?date_from=${encodeURIComponent(f)}&date_to=${encodeURIComponent(t)}${branchQuery}`);
      if (res.status === 403) {
        setIsForbidden(true);
        setData(null);
        setErrorCode(null);
        return;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setErrorCode(typeof body.code === 'string' ? body.code : null);
        throw new Error(body.error || 'Failed to fetch sales report');
      }
      const json = await res.json();
      setData(json);
      setIsForbidden(false);
      setErrorCode(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unknown error');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(range.from, range.to, branches);
  }, [fetchData, range.from, range.to, branches]);

  const setThisMonth = useCallback(() => {
    const today = toKstDateString(new Date());
    const from = `${today.slice(0, 7)}-01`;
    setRange({ from, to: today });
  }, []);

  const setLastMonth = useCallback(() => {
    const today = toKstDateString(new Date());
    const [y, m] = today.split('-').map(Number);
    const prevY = m === 1 ? y - 1 : y;
    const prevM = m === 1 ? 12 : m - 1;
    const prevMStr = String(prevM).padStart(2, '0');
    const lastDay = new Date(Date.UTC(prevY, prevM, 0)).getUTCDate();
    const from = `${prevY}-${prevMStr}-01`;
    const to = `${prevY}-${prevMStr}-${String(lastDay).padStart(2, '0')}`;
    setRange({ from, to });
  }, []);

  const setThisYear = useCallback(() => {
    const today = toKstDateString(new Date());
    const from = `${today.slice(0, 4)}-01-01`;
    setRange({ from, to: today });
  }, []);

  const handleCustomRange = useCallback((from: string, to: string) => {
    setRange({ from, to });
  }, []);

  const refetch = useCallback(() => {
    fetchData(range.from, range.to, branches);
  }, [fetchData, range.from, range.to, branches]);

  return {
    from: range.from,
    to: range.to,
    data,
    loading,
    error,
    errorCode,
    isForbidden,
    branches,
    setBranches,
    setThisMonth,
    setLastMonth,
    setThisYear,
    handleCustomRange,
    refetch,
  };
}
