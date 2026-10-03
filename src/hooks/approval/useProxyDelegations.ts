'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useApiClient } from '@/lib/apiClient';
import { toast } from 'sonner';

export interface ProxyDelegationItem {
  id: string;
  delegator_uid: string;
  delegator_name: string;
  proxy_uid: string;
  proxy_name: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  created_at: string;
  updated_at: string;
}

export interface CreateDelegationPayload {
  proxy_uid: string;
  start_date: string;
  end_date: string;
  reason?: string;
}

export function useProxyDelegations() {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [delegations, setDelegations] = useState<ProxyDelegationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchDelegations = useCallback(async () => {
    if (!appUser?.company_code) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/approval/proxy-delegate', { method: 'GET' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '위임 목록 조회 실패');
      setDelegations(Array.isArray(data.delegations) ? data.delegations : []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '위임 목록 조회 중 오류가 발생했습니다.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code, apiFetch]);

  useEffect(() => {
    fetchDelegations();
  }, [fetchDelegations]);

  const createDelegation = useCallback(
    async (payload: CreateDelegationPayload): Promise<boolean> => {
      try {
        const res = await apiFetch('/api/approval/proxy-delegate', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || '대결 위임 등록 실패');
          return false;
        }
        toast.success('대결 위임이 성공적으로 등록되었습니다.');
        await fetchDelegations();
        return true;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '위임 등록 중 오류가 발생했습니다.';
        toast.error(msg);
        return false;
      }
    },
    [apiFetch, fetchDelegations]
  );

  const revokeDelegation = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const res = await apiFetch('/api/approval/proxy-delegate', {
          method: 'PATCH',
          body: JSON.stringify({ id, status: 'REVOKED' }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || '위임 취소 실패');
          return false;
        }
        toast.success('결재 위임이 취소되었습니다.');
        await fetchDelegations();
        return true;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '위임 취소 중 오류가 발생했습니다.';
        toast.error(msg);
        return false;
      }
    },
    [apiFetch, fetchDelegations]
  );

  return {
    delegations,
    loading,
    error,
    fetchDelegations,
    createDelegation,
    revokeDelegation,
  };
}
