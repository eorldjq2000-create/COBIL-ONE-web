'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';

export interface AutoBankAccount {
  organization: string;
  account_masked: string;
  connected_at: string;
}

export interface BankSyncResult {
  success: boolean;
  fetched: number;
  inserted: number;
  duplicates: number;
  message?: string;
}

export interface BankConnectionState {
  enabled: boolean;
  connected: boolean;
  accounts: AutoBankAccount[];
  lastSync: {
    started_at: string;
    finished_at: string;
    status: 'OK' | 'PARTIAL' | 'ERROR';
    range: { start: string; end: string };
    written: number;
    skipped: number;
  } | null;
}

export function useBankCodefConnection() {
  const { appUser } = useAuth();
  const [state, setState] = useState<BankConnectionState | null>(null);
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
      const res = await fetch('/api/finance/bank/auto/connection', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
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

  const connectAccount = useCallback(async (params: {
    organization: string;
    accountNo: string;
    alias?: string;
    password?: string;
    certPassword?: string;
  }) => {
    setIsConnecting(true);
    try {
      const payload = { ...params };
      params.password = '';
      params.certPassword = '';
      const res = await fetch('/api/finance/bank/auto/connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await fetchStatus();
        return { success: true };
      }
      return { success: false, error: data.error || 'CONNECT_FAILED', code: data.code };
    } catch {
      return { success: false, error: 'NETWORK_ERROR' };
    } finally {
      setIsConnecting(false);
    }
  }, [fetchStatus]);

  const disconnectAccount = useCallback(async (organization: string) => {
    setIsDisconnecting(true);
    try {
      const res = await fetch(`/api/finance/bank/auto/connection?organization=${encodeURIComponent(organization)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      await fetchStatus();
      return { success: res.ok, error: data.error };
    } catch {
      return { success: false, error: 'NETWORK_ERROR' };
    } finally {
      setIsDisconnecting(false);
    }
  }, [fetchStatus]);

  const mapAccount = useCallback(async (params: {
    accountId: string;
    organization: string;
    accountNo: string;
    enabled?: boolean;
  }) => {
    try {
      const res = await fetch('/api/finance/bank/auto/accounts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      return { success: res.ok };
    } catch {
      return { success: false };
    }
  }, []);

  const syncTransactions = useCallback(async (params: {
    from: string;
    to: string;
    account_ids?: string[];
  }): Promise<{ success: boolean; data?: BankSyncResult; error?: string; code?: string }> => {
    setIsSyncing(true);
    try {
      const res = await fetch('/api/finance/bank/auto/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      await fetchStatus();
      if (!res.ok) {
        return { success: false, error: data.error || 'SYNC_FAILED', code: data.code };
      }
      return { success: true, data };
    } catch {
      return { success: false, error: 'NETWORK_ERROR' };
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
    connectAccount,
    disconnectAccount,
    mapAccount,
    syncTransactions,
  };
}
