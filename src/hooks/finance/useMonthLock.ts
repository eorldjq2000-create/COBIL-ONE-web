import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch } from '@/lib/v2/client';

export interface MonthLockStatus {
  month: string;
  locked: boolean;
  locked_at?: string;
  locked_by?: string;
  unlocked_at?: string;
  unlocked_by?: string;
}

export function getDefaultPreviousMonth(): string {
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const kst = new Date(utc + 9 * 3600000);
  let year = kst.getFullYear();
  let month = kst.getMonth();
  if (month === 0) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function useMonthLock(initialMonth?: string) {
  const { appUser } = useAuth();
  const company_code = appUser?.company_code || undefined;

  const [month, setMonth] = useState<string>(initialMonth || getDefaultPreviousMonth());
  const [lockStatus, setLockStatus] = useState<MonthLockStatus | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchLockStatus = useCallback(async (targetMonth?: string) => {
    const queryMonth = targetMonth || month;
    if (!queryMonth) return;
    setLoading(true);
    setError(null);
    try {
      const data = await v2Fetch<MonthLockStatus>(`/api/v2/finance/month-locks?month=${encodeURIComponent(queryMonth)}`, {
        companyId: company_code,
      });
      setLockStatus({
        month: data.month,
        locked: Boolean(data.locked),
        locked_at: data.locked_at,
        locked_by: data.locked_by,
        unlocked_at: data.unlocked_at,
        unlocked_by: data.unlocked_by,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '마감 상태 조회 오류';
      setError(msg);
      setLockStatus(null);
    } finally {
      setLoading(false);
    }
  }, [month, company_code]);

  const setMonthLock = useCallback(async (targetMonth: string, locked: boolean, reason?: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await v2Fetch<MonthLockStatus>('/api/v2/finance/month-locks', {
        method: 'POST',
        body: JSON.stringify(reason ? { month: targetMonth, locked, reason } : { month: targetMonth, locked }),
        companyId: company_code,
      });
      setLockStatus({
        month: data.month,
        locked: Boolean(data.locked),
        locked_at: data.locked_at,
        locked_by: data.locked_by,
      });
      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '마감 설정 변경 오류';
      setError(msg);
      return { success: false, error: msg };
    } finally {
      setLoading(false);
    }
  }, [company_code]);

  useEffect(() => {
    if (month) {
      void fetchLockStatus(month);
    }
  }, [month, fetchLockStatus]);

  return {
    month,
    setMonth,
    lockStatus,
    loading,
    error,
    fetchLockStatus,
    setMonthLock,
  };
}
