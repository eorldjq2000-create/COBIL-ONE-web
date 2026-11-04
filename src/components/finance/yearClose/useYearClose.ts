'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { toKstDateString } from '@/lib/kst';
import type {
  YearCloseQueryResult,
  BalanceComparisonRow,
} from './types';

function createIdempotencyKey(year: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `fyc-${year}-${crypto.randomUUID()}`;
  }
  return `fyc-${year}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function useYearClose(initialYear?: number) {
  const { currentUser, appUser } = useAuth();
  const currentKstYear = useMemo(() => {
    const kst = toKstDateString();
    return Number(kst.slice(0, 4)) || 2026;
  }, []);

  const [year, setYear] = useState<number>(initialYear || currentKstYear);
  const [statusData, setStatusData] = useState<YearCloseQueryResult | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isActing, setIsActing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const isMaster = Boolean(appUser?.role === 'master');
  const isMasterOrAdmin = Boolean(isMaster || appUser?.role === 'admin');
  const isBranchUser = Boolean(
    appUser?.branch_uid &&
    appUser?.branch_uid !== 'headquarters' &&
    appUser?.branch_uid !== 'main'
  );

  const fetchStatus = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const token = await currentUser?.getIdToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/finance/year-close/${year}/checklist`, {
        headers,
        cache: 'no-store',
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }
      const data: YearCloseQueryResult = await res.json();
      setStatusData(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '요청 실패';
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, year]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const handleStartClosing = useCallback(async (): Promise<boolean> => {
    setIsActing(true);
    setError(null);
    try {
      const token = await currentUser?.getIdToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/finance/year-close/${year}/start`, {
        method: 'POST',
        headers,
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }
      await fetchStatus();
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '결산 시작 실패';
      setError(msg);
      return false;
    } finally {
      setIsActing(false);
    }
  }, [currentUser, year, fetchStatus]);

  const handleExecuteClose = useCallback(async (): Promise<boolean> => {
    setIsActing(true);
    setError(null);
    try {
      const token = await currentUser?.getIdToken();
      const idempotencyKey = createIdempotencyKey(year);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-idempotency-key': idempotencyKey,
      };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/finance/year-close/${year}/close`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ idempotency_key: idempotencyKey }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }
      await fetchStatus();
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '결산 확정 실패';
      setError(msg);
      return false;
    } finally {
      setIsActing(false);
    }
  }, [currentUser, year, fetchStatus]);

  const handleReopen = useCallback(
    async (reason: string): Promise<boolean> => {
      setIsActing(true);
      setError(null);
      try {
        const token = await currentUser?.getIdToken();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const res = await fetch(`/api/finance/year-close/${year}/reopen`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ reason: reason.trim() }),
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
        await fetchStatus();
        return true;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '재오픈 실패';
        setError(msg);
        return false;
      } finally {
        setIsActing(false);
      }
    },
    [currentUser, year, fetchStatus]
  );

  const comparisonRows: BalanceComparisonRow[] = useMemo(() => {
    const list = statusData?.preview?.carryforwardBalances || [];
    return list.map((item) => ({
      code: item.code,
      name: item.name,
      category: item.category,
      closingBalance: item.amount,
      openingBalance: item.amount,
      diff: 0,
      matched: true,
    }));
  }, [statusData]);

  return {
    year,
    setYear,
    statusData,
    isLoading,
    isActing,
    error,
    isMaster,
    isMasterOrAdmin,
    isBranchUser,
    fetchStatus,
    handleStartClosing,
    handleExecuteClose,
    handleReopen,
    comparisonRows,
  };
}
