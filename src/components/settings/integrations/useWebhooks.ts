import { useCallback, useEffect, useState, useRef } from 'react';
import { apiFetch } from '@/lib/apiClient';

export interface WebhookEndpointItem {
  id: string;
  url_display: string;
  events: string[];
  status: 'ACTIVE' | 'DISABLED';
  disabled_reason: 'MANUAL' | 'AUTO_FAILING' | 'PLAN_ENDED' | null;
  failing: boolean;
  secret_hint: string;
  created_at: string | null;
}

export interface WebhookDeliveryItem {
  id: string;
  type: string;
  endpoint_id: string;
  status: 'DELIVERED' | 'RETRY' | 'DEAD';
  attempts: number;
  last_status: number | null;
  last_error: string | null;
  created_at: string | null;
}

export interface CreateEndpointInput {
  url: string;
  events: string[];
}

export function useWebhooks() {
  const [endpoints, setEndpoints] = useState<WebhookEndpointItem[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryItem[]>([]);
  const [maxEndpoints, setMaxEndpoints] = useState<number>(5);
  const [enabled, setEnabled] = useState<boolean>(true);
  const [keyConfigured, setKeyConfigured] = useState<boolean>(true);
  const [planPaid, setPlanPaid] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [forbidden, setForbidden] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const createIdempKeyRef = useRef<string>(crypto.randomUUID());

  const fetchWebhooks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/settings/webhooks');
      if (res.status === 403) {
        setForbidden(true);
        return;
      }
      if (!res.ok) {
        setError('FETCH_FAILED');
        return;
      }
      const data = await res.json();
      if (Array.isArray(data.endpoints)) setEndpoints(data.endpoints);
      if (Array.isArray(data.deliveries)) setDeliveries(data.deliveries);
      if (typeof data.max_endpoints === 'number') setMaxEndpoints(data.max_endpoints);
      setEnabled(Boolean(data.enabled));
      setKeyConfigured(data.key_configured !== false);
      setPlanPaid(Boolean(data.plan_paid));
    } catch {
      setError('NETWORK_ERROR');
    } finally {
      setLoading(false);
    }
  }, []);

  const createEndpoint = useCallback(
    async (input: CreateEndpointInput): Promise<{ endpoint: WebhookEndpointItem; secret: string } | null> => {
      const res = await apiFetch('/api/settings/webhooks', {
        method: 'POST',
        headers: { 'Idempotency-Key': createIdempKeyRef.current },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || 'CREATE_FAILED');
      }
      createIdempKeyRef.current = crypto.randomUUID();
      const data = await res.json();
      await fetchWebhooks();
      return data;
    },
    [fetchWebhooks]
  );

  const toggleEndpoint = useCallback(
    async (id: string, status: 'ACTIVE' | 'DISABLED'): Promise<boolean> => {
      try {
        const res = await apiFetch(`/api/settings/webhooks/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        });
        if (!res.ok) return false;
        await fetchWebhooks();
        return true;
      } catch {
        return false;
      }
    },
    [fetchWebhooks]
  );

  const deleteEndpoint = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const res = await apiFetch(`/api/settings/webhooks/${id}`, {
          method: 'DELETE',
        });
        if (!res.ok) return false;
        await fetchWebhooks();
        return true;
      } catch {
        return false;
      }
    },
    [fetchWebhooks]
  );

  const testEndpoint = useCallback(
    async (id: string): Promise<{ ok: boolean; status_code?: number; error?: string }> => {
      try {
        const res = await apiFetch(`/api/settings/webhooks/${id}/test`, {
          method: 'POST',
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({}),
        });
        const data = await res.json().catch(() => ({}));
        await fetchWebhooks();
        return { ok: Boolean(data.ok), status_code: data.status_code, error: data.error };
      } catch {
        return { ok: false, error: 'NETWORK_ERROR' };
      }
    },
    [fetchWebhooks]
  );

  const resendDelivery = useCallback(
    async (deliveryId: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await apiFetch(`/api/settings/webhooks/deliveries/${deliveryId}/resend`, {
          method: 'POST',
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({}),
        });
        const data = await res.json().catch(() => ({}));
        await fetchWebhooks();
        return { ok: Boolean(data.ok), error: data.error };
      } catch {
        return { ok: false, error: 'NETWORK_ERROR' };
      }
    },
    [fetchWebhooks]
  );

  const resendFailed = useCallback(
    async (id: string): Promise<{ ok: boolean; sent?: number; delivered?: number; failed?: number }> => {
      try {
        const res = await apiFetch(`/api/settings/webhooks/${id}/resend-failed`, {
          method: 'POST',
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify({}),
        });
        const data = await res.json().catch(() => ({}));
        await fetchWebhooks();
        return { ok: Boolean(res.ok), sent: data.sent, delivered: data.delivered, failed: data.failed };
      } catch {
        return { ok: false };
      }
    },
    [fetchWebhooks]
  );

  useEffect(() => {
    fetchWebhooks();
  }, [fetchWebhooks]);

  return {
    endpoints,
    deliveries,
    maxEndpoints,
    enabled,
    keyConfigured,
    planPaid,
    loading,
    forbidden,
    error,
    fetchWebhooks,
    createEndpoint,
    toggleEndpoint,
    deleteEndpoint,
    testEndpoint,
    resendDelivery,
    resendFailed,
  };
}
