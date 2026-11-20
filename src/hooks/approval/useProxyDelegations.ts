'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useApiClient } from '@/lib/apiClient';
import { v2Fetch } from '@/lib/v2/client';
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
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED' | 'CANCELLED';
  created_at: string;
  updated_at: string;
  delegator_id?: string;
  delegate_id?: string;
  starts_at?: string;
  ends_at?: string;
  resource_filter?: Record<string, unknown>;
}

export interface CreateDelegationPayload {
  proxy_uid: string;
  start_date: string;
  end_date: string;
  reason?: string;
  proxy_name?: string;
  delegator_uid?: string;
  delegator_id?: string;
  delegate_id?: string;
  starts_at?: string;
  ends_at?: string;
  resource_filter?: Record<string, unknown>;
}

export function useProxyDelegations() {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [delegations, setDelegations] = useState<ProxyDelegationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const company_code = appUser?.company_code || (appUser as any)?.company_id;

  const fetchDelegations = useCallback(async () => {
    if (!company_code) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v2/r/approval-delegations', {
        method: 'GET',
        headers: { 'x-company-id': company_code },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '위임 목록 조회 실패');
      const rawRows = Array.isArray(data.rows)
        ? data.rows
        : Array.isArray(data.delegations)
        ? data.delegations
        : [];
      const mapped: ProxyDelegationItem[] = rawRows.map((item: any) => ({
        id: item.id,
        delegator_uid: item.delegator_uid || item.delegator_id || '',
        delegator_name: item.delegator_name || item.resource_filter?.delegator_name || '',
        proxy_uid: item.proxy_uid || item.delegate_id || '',
        proxy_name: item.proxy_name || item.resource_filter?.proxy_name || '',
        start_date: item.start_date || (item.starts_at ? String(item.starts_at).slice(0, 10) : ''),
        end_date: item.end_date || (item.ends_at ? String(item.ends_at).slice(0, 10) : ''),
        starts_at: item.starts_at,
        ends_at: item.ends_at,
        reason: item.reason || item.resource_filter?.reason || '',
        status: item.status || 'ACTIVE',
        created_at: item.created_at || '',
        updated_at: item.updated_at || '',
        delegator_id: item.delegator_id || item.delegator_uid,
        delegate_id: item.delegate_id || item.proxy_uid,
        resource_filter: item.resource_filter,
      }));
      setDelegations(mapped);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '위임 목록 조회 중 오류가 발생했습니다.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [company_code, apiFetch]);

  useEffect(() => {
    fetchDelegations();
  }, [fetchDelegations]);

  const createDelegationRef = useRef<{ sig: string; key: string } | null>(null);
  const revokeDelegationRef = useRef<{ sig: string; key: string } | null>(null);

  const createDelegation = useCallback(
    async (payload: CreateDelegationPayload): Promise<boolean> => {
      try {
        const delegatorId = payload.delegator_id || payload.delegator_uid || appUser?.member_id || '';
        const delegateId = payload.delegate_id || payload.proxy_uid || '';
        const startsAt = payload.starts_at || (payload.start_date ? (payload.start_date.includes('T') ? payload.start_date : `${payload.start_date}T00:00:00.000Z`) : new Date().toISOString());
        const endsAt = payload.ends_at || (payload.end_date ? (payload.end_date.includes('T') ? payload.end_date : `${payload.end_date}T23:59:59.999Z`) : new Date().toISOString());

        const body: Record<string, unknown> = {
          delegator_id: delegatorId,
          delegate_id: delegateId,
          starts_at: startsAt,
          ends_at: endsAt,
          resource_filter: {
            ...(payload.resource_filter || {}),
            ...(payload.reason ? { reason: payload.reason } : {}),
            ...(payload.proxy_name ? { proxy_name: payload.proxy_name } : {}),
          },
        };

        const path = '/api/v2/r/approval-delegations';
        const bodyStr = JSON.stringify(body);
        const sig = JSON.stringify(['POST', path, bodyStr]);
        if (!createDelegationRef.current || createDelegationRef.current.sig !== sig) {
          createDelegationRef.current = { sig, key: crypto.randomUUID() };
        }
        await v2Fetch(path, {
          method: 'POST',
          companyId: company_code,
          headers: {
            'Idempotency-Key': createDelegationRef.current.key,
            ...(company_code ? { 'x-company-id': company_code } : {}),
          },
          body: bodyStr,
        });
        createDelegationRef.current = null;
        toast.success('대결 위임이 성공적으로 등록되었습니다.');
        await fetchDelegations();
        return true;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '위임 등록 중 오류가 발생했습니다.';
        toast.error(msg);
        return false;
      }
    },
    [fetchDelegations, appUser?.uid, company_code]
  );

  const revokeDelegation = useCallback(
    async (id: string, reason = '결재 위임 취소'): Promise<boolean> => {
      try {
        const path = `/api/v2/r/approval-delegations/${encodeURIComponent(id)}/cancel`;
        const bodyStr = JSON.stringify({ reason });
        const sig = JSON.stringify(['POST', path, bodyStr]);
        if (!revokeDelegationRef.current || revokeDelegationRef.current.sig !== sig) {
          revokeDelegationRef.current = { sig, key: crypto.randomUUID() };
        }
        await v2Fetch(path, {
          method: 'POST',
          companyId: company_code,
          headers: {
            'Idempotency-Key': revokeDelegationRef.current.key,
            ...(company_code ? { 'x-company-id': company_code } : {}),
          },
          body: bodyStr,
        });
        revokeDelegationRef.current = null;
        toast.success('결재 위임이 취소되었습니다.');
        await fetchDelegations();
        return true;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '위임 취소 중 오류가 발생했습니다.';
        toast.error(msg);
        return false;
      }
    },
    [fetchDelegations, company_code]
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
