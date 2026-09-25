'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';

export interface CodefAccount {
  organization: string;
  connected_at: string;
}

export interface CodefLastSync {
  started_at: string;
  finished_at: string;
  status: 'OK' | 'PARTIAL' | 'ERROR';
  range: { start: string; end: string };
  written: number;
  skipped: number;
  error_code?: string;
}

export interface CodefConnectionState {
  enabled: boolean;
  killSwitchOn: boolean;
  env: 'sandbox' | 'demo' | 'production';
  connected: boolean;
  accounts: CodefAccount[];
  lastSync: CodefLastSync | null;
  dailyRemaining: number;
  needsReconnect: boolean;
}

export interface CodefConsentsPayload {
  collection: boolean;
  third_party: boolean;
  version: string;
}

export interface ConnectCardParams {
  organization: string;
  id: string;
  password: string;
  loginTypeLevel?: string;
  clientTypeLevel?: string;
  consents: CodefConsentsPayload;
}

export interface SyncResult {
  status: 'OK' | 'PARTIAL' | 'ERROR';
  written: number;
  updated: number;
  skipped: number;
  errors: Array<{ organization: string; code: string; message: string }>;
}

export function useCodefCardConnection() {
  const { appUser } = useAuth();
  const [state, setState] = useState<CodefConnectionState | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [isDisconnecting, setIsDisconnecting] = useState<boolean>(false);

  const fetchStatus = useCallback(async () => {
    if (!appUser?.company_code) {
      setState(null);
      setIsLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/finance/cards/codef/connection', { cache: 'no-store' });
      if (res.ok) {
        const data: CodefConnectionState = await res.json();
        setState(data);
      } else {
        setState(null);
      }
    } catch {
      setState(null);
    } finally {
      setIsLoading(false);
    }
  }, [appUser?.company_code]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const connectCard = useCallback(async (params: ConnectCardParams) => {
    setIsConnecting(true);
    try {
      const payload = {
        organization: params.organization,
        id: params.id,
        password: params.password,
        consents: params.consents,
        ...(params.loginTypeLevel ? { loginTypeLevel: params.loginTypeLevel } : {}),
        ...(params.clientTypeLevel ? { clientTypeLevel: params.clientTypeLevel } : {}),
      };
      params.password = ''; // 메모리 즉시 비우기
      const res = await fetch('/api/finance/cards/codef/connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await fetchStatus();
        return { success: true };
      }
      return { success: false, error: data.error || 'CONNECT_FAILED', message: data.message };
    } catch (err: any) {
      return { success: false, error: 'NETWORK_ERROR', message: err?.message };
    } finally {
      setIsConnecting(false);
    }
  }, [fetchStatus]);

  const disconnectCard = useCallback(async (organization: string) => {
    setIsDisconnecting(true);
    try {
      const res = await fetch(`/api/finance/cards/codef/connection?organization=${encodeURIComponent(organization)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      await fetchStatus();
      return { success: res.ok, error: data.error, message: data.message };
    } catch (err: any) {
      return { success: false, error: 'NETWORK_ERROR', message: err?.message };
    } finally {
      setIsDisconnecting(false);
    }
  }, [fetchStatus]);

  const syncCards = useCallback(async () => {
    setIsSyncing(true);
    try {
      const idempotencyKey = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `sync-${Date.now()}`;
      const res = await fetch('/api/finance/cards/codef/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idempotencyKey }),
      });
      const data = await res.json().catch(() => ({}));
      await fetchStatus();
      if (!res.ok) {
        return { success: false, error: data.error || 'SYNC_FAILED', message: data.message };
      }
      return { success: true, data: data as SyncResult };
    } catch (err: any) {
      return { success: false, error: 'NETWORK_ERROR', message: err?.message };
    } finally {
      setIsSyncing(false);
    }
  }, [fetchStatus]);

  return {
    state,
    isLoading,
    isSyncing,
    isConnecting,
    isDisconnecting,
    fetchStatus,
    connectCard,
    disconnectCard,
    syncCards,
  };
}
