import { useState, useEffect, useCallback } from 'react';
import { auth } from '@/lib/firebase';

export interface AdminMfaGraceInfo {
  msLeft: number;
  loginsLeft: number;
}

export interface AdminMfaStatusResponse {
  outcome: 'ok' | 'grace' | 'challenge' | 'enroll' | 'not_configured';
  enrolled: boolean;
  configured: boolean;
  grace: AdminMfaGraceInfo | null;
  backupCodesLeft: number | null;
}

export type MfaUiState =
  | 'loading'
  | 'ok'
  | 'grace'
  | 'challenge'
  | 'enroll'
  | 'not_configured'
  | 'locked'
  | 'error';

export function deriveMfaUiState(
  status: AdminMfaStatusResponse | null,
  error?: string | null
): MfaUiState {
  if (error) {
    if (error.includes('ACCOUNT_LOCKED') || error.includes('RATE_LIMIT_EXCEEDED')) return 'locked';
    if (error.includes('ADMIN_MFA_NOT_CONFIGURED')) return 'not_configured';
    if (error.includes('AUTH_MFA_REQUIRED')) return 'challenge';
    if (error.includes('AUTH_MFA_ENROLL_REQUIRED')) return 'enroll';
    return 'error';
  }
  if (!status) return 'loading';
  if (status.configured === false || status.outcome === 'not_configured') return 'not_configured';
  if (status.outcome === 'ok') return 'ok';
  if (status.outcome === 'grace') return 'grace';
  if (status.outcome === 'challenge') return 'challenge';
  if (status.outcome === 'enroll') return 'enroll';
  return 'error';
}

async function getAuthHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('AUTH_REQUIRED: Not authenticated');
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export function useAdminMfa() {
  const [status, setStatus] = useState<AdminMfaStatusResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      setIsLoading(true);
      const headers = await getAuthHeader();
      const res = await fetch('/api/admin/mfa/status', { headers });
      if (res.status === 503) {
        setStatus({ outcome: 'not_configured', enrolled: false, configured: false, grace: null, backupCodesLeft: null });
        setError('ADMIN_MFA_NOT_CONFIGURED');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch MFA status');
      }
      setStatus(data);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Status check failed');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();

    const handleFocus = () => {
      fetchStatus();
    };

    window.addEventListener('focus', handleFocus);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchStatus();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchStatus]);

  const setup = useCallback(async () => {
    const headers = await getAuthHeader();
    const res = await fetch('/api/admin/mfa/setup', { method: 'POST', headers });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Setup failed');
    return data as { otpauthUrl: string; secret: string };
  }, []);

  const enroll = useCallback(async (code: string) => {
    const headers = await getAuthHeader();
    const res = await fetch('/api/admin/mfa/enroll', {
      method: 'POST',
      headers,
      body: JSON.stringify({ code }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Enroll failed');
    if (data.refreshToken && auth.currentUser) {
      await auth.currentUser.getIdToken(true);
    }
    await fetchStatus();
    return data as { backupCodes: string[] };
  }, [fetchStatus]);

  const verify = useCallback(async (code: string) => {
    const headers = await getAuthHeader();
    const res = await fetch('/api/admin/mfa/verify', {
      method: 'POST',
      headers,
      body: JSON.stringify({ code }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Verification failed');
    if (data.refreshToken && auth.currentUser) {
      await auth.currentUser.getIdToken(true);
    }
    await fetchStatus();
    return data as { backupCodesLeft: number };
  }, [fetchStatus]);

  const regenerateBackupCodes = useCallback(async () => {
    const headers = await getAuthHeader();
    const res = await fetch('/api/admin/mfa/backup-codes', { method: 'POST', headers });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Backup code regeneration failed');
    await fetchStatus();
    return data as { backupCodes: string[] };
  }, [fetchStatus]);

  const reset = useCallback(async (targetUid: string) => {
    const headers = await getAuthHeader();
    const res = await fetch('/api/admin/mfa/reset', {
      method: 'POST',
      headers,
      body: JSON.stringify({ targetUid }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Reset failed');
    return true;
  }, []);

  const uiState = deriveMfaUiState(status, error);

  return {
    status,
    isLoading,
    error,
    uiState,
    refreshStatus: fetchStatus,
    setup,
    enroll,
    verify,
    regenerateBackupCodes,
    reset,
  };
}
