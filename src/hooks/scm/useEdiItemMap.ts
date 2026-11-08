'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { useAuth } from '@/contexts/AuthContext';
import { fetchMasterData, type Item } from '@/hooks/masterItems/masterItemsFetcher';
import type { EdiItemMapEntry, ImportPreviewResult } from '@/components/SCM/edi/ediItemMap.logic';

export type { ImportPreviewResult };

export function useEdiItemMap(partnerId: string) {
  const isMounted = useRef(true);
  const { appUser } = useAuth();
  const company_code = appUser?.company_code || (appUser as any)?.userData?.company_code || '';

  const [items, setItems] = useState<Item[]>([]);
  const [itemMap, setItemMap] = useState<EdiItemMapEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [previewResult, setPreviewResult] = useState<ImportPreviewResult | null>(null);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  const reload = useCallback(async () => {
    if (!partnerId) return;
    if (isMounted.current) setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/scm/edi/partners/${partnerId}/item-map`);
      const data = await res.json();
      if (!res.ok) {
        if (isMounted.current) setError(data.error || 'INTERNAL_ERROR');
      } else if (isMounted.current) {
        setItemMap(Array.isArray(data.item_map) ? data.item_map : []);
      }
    } catch {
      if (isMounted.current) setError('INTERNAL_ERROR');
    } finally {
      if (isMounted.current) setIsLoading(false);
    }
  }, [partnerId]);

  useEffect(() => {
    if (company_code) {
      fetchMasterData(company_code)
        .then((res) => { if (isMounted.current) setItems(res.items || []); })
        .catch((e) => {
          console.error('[useEdiItemMap] fetchMasterData error:', e);
          if (isMounted.current) setError('MASTER_DATA_LOAD_FAILED');
        });
    }
  }, [company_code]);

  useEffect(() => { reload(); }, [reload]);

  const saveLine = useCallback(
    async (sku: string, input: { item_id: string; uom?: string; active?: boolean }) => {
      if (isMounted.current) setIsActionLoading(true);
      try {
        const encodedSku = encodeURIComponent(sku.trim());
        const res = await apiFetch(`/api/scm/edi/partners/${partnerId}/item-map/${encodedSku}`, {
          method: 'PUT',
          body: JSON.stringify(input),
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error || 'INTERNAL_ERROR' };
        await reload();
        return { ok: true };
      } catch {
        return { ok: false, error: 'INTERNAL_ERROR' };
      } finally {
        if (isMounted.current) setIsActionLoading(false);
      }
    },
    [partnerId, reload]
  );

  const deleteLine = useCallback(
    async (sku: string) => {
      if (isMounted.current) setIsActionLoading(true);
      try {
        const encodedSku = encodeURIComponent(sku.trim());
        const res = await apiFetch(`/api/scm/edi/partners/${partnerId}/item-map/${encodedSku}`, {
          method: 'DELETE',
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error || 'INTERNAL_ERROR' };
        await reload();
        return { ok: true };
      } catch {
        return { ok: false, error: 'INTERNAL_ERROR' };
      } finally {
        if (isMounted.current) setIsActionLoading(false);
      }
    },
    [partnerId, reload]
  );

  const previewImport = useCallback(
    async (file: File) => {
      setIsImporting(true);
      try {
        const fd = new FormData();
        fd.append('file', file);
        const res = await apiFetch(`/api/scm/edi/partners/${partnerId}/item-map/import`, {
          method: 'POST',
          body: fd,
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error || 'INVALID_EXCEL' };
        const key = crypto.randomUUID();
        if (isMounted.current) {
          setPreviewFile(file);
          setIdempotencyKey(key);
          setPreviewResult(data);
        }
        return { ok: true, preview: data };
      } catch {
        return { ok: false, error: 'INTERNAL_ERROR' };
      } finally {
        if (isMounted.current) setIsImporting(false);
      }
    },
    [partnerId]
  );

  const commitImport = useCallback(async () => {
    if (!previewFile || !idempotencyKey) return { ok: false, error: 'NO_PREVIEW' };
    setIsImporting(true);
    try {
      const fd = new FormData();
      fd.append('file', previewFile);
      const res = await apiFetch(`/api/scm/edi/partners/${partnerId}/item-map/import?commit=true`, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === 'IDEMPOTENCY_KEY_REUSED' && isMounted.current) {
          setIdempotencyKey(null);
          setPreviewResult(null);
          setPreviewFile(null);
        }
        return { ok: false, error: data.error || 'COMMIT_FAILED' };
      }
      if (isMounted.current) {
        setPreviewResult(null);
        setPreviewFile(null);
        setIdempotencyKey(null);
      }
      await reload();
      return { ok: true, result: data };
    } catch {
      return { ok: false, error: 'INTERNAL_ERROR' };
    } finally {
      if (isMounted.current) setIsImporting(false);
    }
  }, [partnerId, previewFile, idempotencyKey, reload]);

  const resetImport = useCallback(() => {
    setPreviewResult(null);
    setPreviewFile(null);
    setIdempotencyKey(null);
  }, []);

  return {
    items,
    itemMap,
    isLoading,
    isActionLoading,
    error,
    reload,
    saveLine,
    deleteLine,
    previewResult,
    previewFile,
    isImporting,
    previewImport,
    commitImport,
    resetImport,
  };
}
