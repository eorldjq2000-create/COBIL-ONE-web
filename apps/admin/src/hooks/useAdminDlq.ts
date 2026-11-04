'use client';

import { useState, useEffect, useCallback } from 'react';
import { auth } from '@/lib/firebase';
import { toast } from 'sonner';

export interface DlqItem {
  id: string;
  company_code: string | null;
  source: string;
  error_reason: string;
  created_at: number;
}

export function useAdminDlq() {
  const [items, setItems] = useState<DlqItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const fetchDlq = useCallback(async (isRefresh = false) => {
    if (isRefresh) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      const res = await fetch('/api/admin/dlq', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '실패 대기열을 불러오지 못했습니다.');
      }

      setItems(data.items || []);
      setTruncated(Boolean(data.truncated));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '실패 대기열 조회 중 오류가 발생했습니다.';
      console.error('[useAdminDlq] fetch error:', err);
      toast.error(message);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDlq();
  }, [fetchDlq]);

  const resolveItem = async (dlqItemId: string): Promise<boolean> => {
    setResolvingId(dlqItemId);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error('인증 토큰이 유효하지 않습니다.');
      }

      const res = await fetch('/api/admin/dlq/resolve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ dlqItemId }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '해결 처리에 실패했습니다.');
      }

      setItems((prev) => prev.filter((item) => item.id !== dlqItemId));
      if (data.duplicate) {
        toast.info('이미 해결 처리된 항목입니다.');
      } else {
        toast.success('해결 표시되었습니다.');
      }
      return true;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '해결 처리 중 오류가 발생했습니다.';
      console.error('[useAdminDlq] resolve error:', err);
      toast.error(message);
      return false;
    } finally {
      setResolvingId(null);
    }
  };

  return {
    items,
    isLoading,
    isRefreshing,
    truncated,
    resolvingId,
    fetchDlq,
    resolveItem,
  };
}
