import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';

export type IntegrityStatus = 'loading' | 'verified' | 'tampered' | 'no_hash' | 'error';

export interface UseApprovalIntegrityReturn {
  status: IntegrityStatus;
  hasHash: boolean;
  match: boolean;
  hashed: string | null;
  hashedAt: string | null;
  error: string | null;
  refetch: () => Promise<void>;
}

export function useApprovalIntegrity(
  approvalId?: string | null,
  enabled: boolean = true
): UseApprovalIntegrityReturn {
  const { currentUser } = useAuth();
  const [status, setStatus] = useState<IntegrityStatus>('loading');
  const [hasHash, setHasHash] = useState(false);
  const [match, setMatch] = useState(false);
  const [hashed, setHashed] = useState<string | null>(null);
  const [hashedAt, setHashedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchIntegrity = useCallback(async () => {
    if (!enabled || !approvalId) {
      return;
    }

    setStatus('loading');
    setError(null);

    try {
      const token = await currentUser?.getIdToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const queryParams = new URLSearchParams({
        collectionName: 'Approvals',
        approvalId,
      });

      const res = await fetch(`/api/approval/verify?${queryParams.toString()}`, {
        headers,
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }

      const data = await res.json();
      setHasHash(Boolean(data.has_hash));
      setMatch(Boolean(data.match));
      setHashed(data.hashed || null);
      setHashedAt(data.hashed_at || null);

      if (!data.has_hash) {
        setStatus('no_hash');
      } else if (data.match) {
        setStatus('verified');
      } else {
        setStatus('tampered');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '검증 실패';
      setError(msg);
      setStatus('error');
    }
  }, [enabled, approvalId, currentUser]);

  useEffect(() => {
    if (!enabled || !approvalId) {
      return;
    }

    fetchIntegrity();
  }, [enabled, approvalId, fetchIntegrity]);

  return {
    status,
    hasHash,
    match,
    hashed,
    hashedAt,
    error,
    refetch: fetchIntegrity,
  };
}
