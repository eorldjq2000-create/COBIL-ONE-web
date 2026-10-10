import { useState, useEffect, useRef, useCallback } from 'react';
import { useApiClient } from '@/lib/apiClient';
import { parseUsageResponse, type UsageMonthlyResponse } from './usageView.logic';

export type UsageMonthlyStatus = 'loading' | 'ready' | 'error' | 'forbidden';

export function useUsageMonthly(month: string | null): {
  status: UsageMonthlyStatus;
  data: UsageMonthlyResponse | null;
  reload: () => void;
} {
  const apiFetch = useApiClient();
  const [status, setStatus] = useState<UsageMonthlyStatus>('loading');
  const [data, setData] = useState<UsageMonthlyResponse | null>(null);

  const aliveRef = useRef(true);
  const seqRef = useRef(0);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const loadData = useCallback(
    async (targetMonth: string | null) => {
      setStatus('loading');
      const seq = ++seqRef.current;
      const url = targetMonth ? `/api/usage/monthly?month=${targetMonth}` : '/api/usage/monthly';

      try {
        const res = await apiFetch(url, { method: 'GET' });
        if (!aliveRef.current || seqRef.current !== seq) return;

        if (res.status === 403) {
          setData(null);
          setStatus('forbidden');
          return;
        }

        const json = await res.json().catch(() => null);
        if (!aliveRef.current || seqRef.current !== seq) return;

        if (res.ok && json) {
          const parsed = parseUsageResponse(json);
          if (parsed) {
            setData(parsed);
            setStatus('ready');
            return;
          }
        }

        setData(null);
        setStatus('error');
      } catch {
        if (aliveRef.current && seqRef.current === seq) {
          setData(null);
          setStatus('error');
        }
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    loadData(month);
  }, [month, loadData]);

  const reload = useCallback(() => {
    loadData(month);
  }, [month, loadData]);

  return { status, data, reload };
}
