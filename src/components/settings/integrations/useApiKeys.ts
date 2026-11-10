import { useCallback, useEffect, useState, useRef } from 'react';
import { apiFetch } from '@/lib/apiClient';

export interface ApiKeyItem {
  id: string;
  name: string;
  prefix: string;
  last4: string;
  scopes: string[];
  created_at: string | null;
  expires_at: string | null;
  revoked: boolean;
  last_used_at: string | null;
  usage: { requests: number; reads: number };
  requests_today: number;
  reads_today: number;
}

export interface IntegrationLimits {
  public_api_max_keys?: number;
}

export interface CreateApiKeyInput {
  name: string;
  scopes: string[];
  expires_in_days: 30 | 90 | 365;
}

export function useApiKeys() {
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [limits, setLimits] = useState<IntegrationLimits | null>(null);
  const [enabled, setEnabled] = useState<boolean>(true);
  const [planPaid, setPlanPaid] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [forbidden, setForbidden] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const createIdempKeyRef = useRef<string>(crypto.randomUUID());

  const fetchKeys = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/settings/api-keys');
      if (res.status === 403) {
        setForbidden(true);
        return;
      }
      if (!res.ok) {
        setError('FETCH_FAILED');
        return;
      }
      const data = await res.json();
      if (Array.isArray(data.keys)) {
        setKeys(data.keys);
      }
      if (data.limits) {
        setLimits(data.limits);
      }
      setEnabled(Boolean(data.enabled));
      setPlanPaid(Boolean(data.plan_paid));
    } catch {
      setError('NETWORK_ERROR');
    } finally {
      setLoading(false);
    }
  }, []);

  const createKey = useCallback(
    async (input: CreateApiKeyInput): Promise<{ key: ApiKeyItem; token: string } | null> => {
      try {
        const res = await apiFetch('/api/settings/api-keys', {
          method: 'POST',
          headers: {
            'Idempotency-Key': createIdempKeyRef.current,
          },
          body: JSON.stringify(input),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          throw new Error(errData?.error || 'CREATE_FAILED');
        }
        createIdempKeyRef.current = crypto.randomUUID();
        const data = await res.json();
        await fetchKeys();
        return data;
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'CREATE_FAILED';
        setError(msg);
        throw e;
      }
    },
    [fetchKeys]
  );

  const revokeKey = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const res = await apiFetch(`/api/settings/api-keys/${id}`, {
          method: 'DELETE',
        });
        if (!res.ok) {
          return false;
        }
        await fetchKeys();
        return true;
      } catch {
        return false;
      }
    },
    [fetchKeys]
  );

  useEffect(() => {
    fetchKeys();
  }, [fetchKeys]);

  return {
    keys,
    limits,
    enabled,
    planPaid,
    loading,
    forbidden,
    error,
    fetchKeys,
    createKey,
    revokeKey,
  };
}
