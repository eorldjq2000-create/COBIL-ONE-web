'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { toKstDateString } from '@/lib/kst';
import type { YearCloseQueryResult, BalanceComparisonRow } from './types';

const DEFAULT_PERIOD_UUID = 'b0000000-0000-0000-0000-000000000001';

function createIdempotencyKey(year: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `fyc-${year}-${crypto.randomUUID()}`;
  }
  return `fyc-${year}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function useYearClose(initialYear?: number) {
  const { currentUser, appUser } = useAuth();
  const currentKstYear = useMemo(() => Number(toKstDateString().slice(0, 4)) || 2026, []);

  const [year, setYear] = useState<number>(initialYear || currentKstYear);
  const [statusData, setStatusData] = useState<YearCloseQueryResult | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isActing, setIsActing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const statusDataRef = useRef<YearCloseQueryResult | null>(null);
  statusDataRef.current = statusData;
  const authRef = useRef({ currentUser, appUser });
  authRef.current = { currentUser, appUser };

  const isMaster = Boolean(appUser?.role === 'master');
  const isMasterOrAdmin = Boolean(isMaster || appUser?.role === 'admin');
  const isBranchUser = Boolean(
    appUser?.branch_uid && appUser?.branch_uid !== 'headquarters' && appUser?.branch_uid !== 'main'
  );

  const fetchStatus = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const { currentUser: u, appUser: a } = authRef.current;
      const token = await u?.getIdToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      if (a?.company_code) headers['x-company-id'] = a.company_code;

      const periodId = (statusDataRef.current as any)?.periodId || (statusDataRef.current as any)?.period_id || DEFAULT_PERIOD_UUID;
      const res = await fetch('/api/v2/finance/periods', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'CHECK', period_id: periodId, row_version: '1', reason: `${year}년도 결산 점검` }),
      });
      if (res.ok) setStatusData(await res.json());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '요청 실패');
    } finally {
      setIsLoading(false);
    }
  }, [year]);

  useEffect(() => { fetchStatus(); }, [fetchStatus]);

  const mutatePeriod = useCallback(async (action: 'CHECK' | 'CLOSE' | 'REOPEN', reason: string, errPrefix: string) => {
    setIsActing(true);
    setError(null);
    try {
      const { currentUser: u, appUser: a } = authRef.current;
      const token = await u?.getIdToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Idempotency-Key': createIdempotencyKey(year),
      };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      if (a?.company_code) headers['x-company-id'] = a.company_code;

      const periodId = (statusDataRef.current as any)?.periodId || (statusDataRef.current as any)?.period_id || DEFAULT_PERIOD_UUID;
      const rowVersion = (statusDataRef.current as any)?.rowVersion || '1';

      const res = await fetch('/api/v2/finance/periods', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action, period_id: periodId, row_version: rowVersion, reason }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || errJson.error || `HTTP ${res.status}`);
      }
      await fetchStatus();
      return true;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : `${errPrefix} 실패`);
      return false;
    } finally {
      setIsActing(false);
    }
  }, [year, fetchStatus]);

  const handleStartClosing = useCallback(() => mutatePeriod('CHECK', `${year}년도 결산 시작`, '결산 시작'), [year, mutatePeriod]);
  const handleExecuteClose = useCallback(() => mutatePeriod('CLOSE', `${year}년도 결산 확정`, '결산 확정'), [year, mutatePeriod]);
  const handleReopen = useCallback((reason: string) => mutatePeriod('REOPEN', reason.trim() || `${year}년도 결산 재오픈`, '재오픈'), [year, mutatePeriod]);

  const comparisonRows: BalanceComparisonRow[] = useMemo(() => {
    const list = statusData?.preview?.carryforwardBalances || [];
    return list.map(item => ({
      code: item.code, name: item.name, category: item.category,
      closingBalance: item.amount, openingBalance: item.amount, diff: 0, matched: true,
    }));
  }, [statusData]);

  return {
    year, setYear, statusData, isLoading, isActing, error,
    isMaster, isMasterOrAdmin, isBranchUser, fetchStatus,
    handleStartClosing, handleExecuteClose, handleReopen, comparisonRows,
  };
}
