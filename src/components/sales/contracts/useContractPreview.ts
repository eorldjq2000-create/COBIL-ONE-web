'use client';

import { useState, useEffect, useRef } from 'react';
import { useApiClient } from '@/lib/apiClient';
import {
  buildPreviewBody,
  type PreviewResponse,
  type ConvertModalState,
} from './convertModal.logic';

export interface UseContractPreviewParams {
  quotation_id: string;
  client_id?: string;
  valid_from: string;
  valid_to: string;
  resolutions?: Record<string, boolean | 'SHORTEN'>;
  enabled?: boolean;
}

export function useContractPreview({
  quotation_id,
  client_id,
  valid_from,
  valid_to,
  resolutions,
  enabled = true,
}: UseContractPreviewParams) {
  const apiFetch = useApiClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);

  const reqSeqRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (!enabled || !quotation_id || !valid_to || !valid_to.trim()) {
      setLoading(false);
      return;
    }

    setLoading(true);

    debounceTimerRef.current = setTimeout(async () => {
      const currentSeq = ++reqSeqRef.current;
      setError(null);

      try {
        const state: ConvertModalState = {
          quotation_id,
          client_id,
          valid_from,
          valid_to,
          resolutions,
        };
        const body = buildPreviewBody(state);

        const res = await apiFetch('/api/sales/contracts/preview', {
          method: 'POST',
          body: JSON.stringify(body),
        });

        if (currentSeq !== reqSeqRef.current) {
          return;
        }

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          setError(errData.code || 'PREVIEW_ERROR');
          setPreview(null);
        } else {
          const data: PreviewResponse = await res.json();
          setPreview(data);
          setError(null);
        }
      } catch (err: unknown) {
        if (currentSeq === reqSeqRef.current) {
          const isAbort = typeof err === 'object' && err !== null && 'name' in err && (err as { name: string }).name === 'AbortError';
          setError(isAbort ? null : 'NETWORK');
          setPreview(null);
        }
      } finally {
        if (currentSeq === reqSeqRef.current) {
          setLoading(false);
        }
      }
    }, 400);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [quotation_id, client_id, valid_from, valid_to, resolutions, enabled, apiFetch]);

  return {
    loading,
    error,
    setError,
    preview,
    setPreview,
  };
}
