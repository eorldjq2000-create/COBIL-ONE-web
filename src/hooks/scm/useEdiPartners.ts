'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { EdiPartner, buildPatchBody } from '@/components/SCM/edi/ediPartner.logic';

export function useEdiPartners(initialPartnerId?: string | null) {
  const isMounted = useRef(true);
  const [partners, setPartners] = useState<EdiPartner[]>([]);
  const [currentPartner, setCurrentPartner] = useState<EdiPartner | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  const safeLoading = useCallback((v: boolean) => { if (isMounted.current) setIsLoading(v); }, []);
  const safeAction = useCallback((v: boolean) => { if (isMounted.current) setIsActionLoading(v); }, []);
  const safeError = useCallback((v: string | null) => { if (isMounted.current) setError(v); }, []);

  const reload = useCallback(async () => {
    safeLoading(true); safeError(null);
    try {
      const res = await apiFetch('/api/scm/edi/partners');
      const data = await res.json();
      if (!res.ok) safeError(data.error || 'INTERNAL_ERROR');
      else if (isMounted.current) setPartners(Array.isArray(data.partners) ? data.partners : []);
    } catch { safeError('INTERNAL_ERROR'); }
    finally { safeLoading(false); }
  }, [safeLoading, safeError]);

  const loadPartner = useCallback(async (id: string) => {
    safeLoading(true); safeError(null);
    try {
      const res = await apiFetch(`/api/scm/edi/partners/${id}`);
      const data = await res.json();
      if (!res.ok) { safeError(data.error || 'INTERNAL_ERROR'); return null; }
      const p = data.partner || data;
      if (isMounted.current) setCurrentPartner(p);
      return p;
    } catch { safeError('INTERNAL_ERROR'); return null; }
    finally { safeLoading(false); }
  }, [safeLoading, safeError]);

  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    if (initialPartnerId) loadPartner(initialPartnerId);
    else setCurrentPartner(null);
  }, [initialPartnerId, loadPartner]);

  const createPartner = useCallback(async (body: Record<string, any>, idemKey: string) => {
    safeAction(true); safeError(null);
    try {
      const res = await apiFetch('/api/scm/edi/partners', {
        method: 'POST', headers: { 'Idempotency-Key': idemKey }, body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) { safeError(data.error || 'INTERNAL_ERROR'); return { ok: false, error: data.error }; }
      await reload();
      return { ok: true, partner_id: data.partner_id as string };
    } catch { safeError('INTERNAL_ERROR'); return { ok: false, error: 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [reload, safeAction, safeError]);

  const updatePartner = useCallback(async (id: string, form: Record<string, any>) => {
    if (!currentPartner) return { ok: false, error: 'NOT_FOUND' };
    safeAction(true); safeError(null);
    try {
      const res = await apiFetch(`/api/scm/edi/partners/${id}`, {
        method: 'PATCH', body: JSON.stringify(buildPatchBody(currentPartner, form)),
      });
      const data = await res.json();
      if (!res.ok) { safeError(data.error || 'INTERNAL_ERROR'); return { ok: false, error: data.error }; }
      await loadPartner(id); await reload();
      return { ok: true };
    } catch { safeError('INTERNAL_ERROR'); return { ok: false, error: 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [currentPartner, loadPartner, reload, safeAction, safeError]);

  const transitionStatus = useCallback(async (id: string, action: 'TO_TEST' | 'GO_LIVE' | 'PAUSE' | 'RESUME') => {
    if (!currentPartner) return { ok: false, error: 'NOT_FOUND' };
    safeAction(true); safeError(null);
    try {
      const res = await apiFetch(`/api/scm/edi/partners/${id}`, {
        method: 'PATCH', body: JSON.stringify({ rev: currentPartner.rev, action }),
      });
      const data = await res.json();
      if (!res.ok) { safeError(data.error || 'INTERNAL_ERROR'); return { ok: false, error: data.error }; }
      await loadPartner(id); await reload();
      return { ok: true };
    } catch { safeError('INTERNAL_ERROR'); return { ok: false, error: 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [currentPartner, loadPartner, reload, safeAction, safeError]);

  const archivePartner = useCallback(async (id: string, rev: number) => {
    safeAction(true); safeError(null);
    try {
      const res = await apiFetch(`/api/scm/edi/partners/${id}`, {
        method: 'DELETE', body: JSON.stringify({ rev }),
      });
      const data = await res.json();
      if (!res.ok) { safeError(data.error || 'INTERNAL_ERROR'); return { ok: false, error: data.error }; }
      if (isMounted.current) setCurrentPartner(null);
      await reload();
      return { ok: true };
    } catch { safeError('INTERNAL_ERROR'); return { ok: false, error: 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [reload, safeAction, safeError]);

  const runConnectionTest = useCallback(async (id: string) => {
    safeAction(true); safeError(null);
    try {
      const res = await apiFetch(`/api/scm/edi/partners/${id}/test`, { method: 'POST' });
      const data = await res.json();
      await loadPartner(id);
      if (!res.ok) { safeError(data.error || 'INTERNAL_ERROR'); return { ok: false, code: data.error }; }
      return { ok: Boolean(data.ok), code: data.code || 'OK' };
    } catch { safeError('INTERNAL_ERROR'); return { ok: false, code: 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [loadPartner, safeAction, safeError]);

  const saveSecret = useCallback(async (id: string, kind: 'password' | 'private_key', value: string) => {
    safeAction(true); safeError(null);
    try {
      const res = await apiFetch(`/api/scm/edi/partners/${id}/secret`, {
        method: 'PUT', body: JSON.stringify({ kind, value }),
      });
      const data = await res.json();
      if (!res.ok) { safeError(data.error || 'INTERNAL_ERROR'); return { ok: false, error: data.error }; }
      await loadPartner(id);
      return { ok: true };
    } catch { safeError('INTERNAL_ERROR'); return { ok: false, error: 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [loadPartner, safeAction, safeError]);

  const deleteSecret = useCallback(async (id: string) => {
    safeAction(true); safeError(null);
    try {
      const res = await apiFetch(`/api/scm/edi/partners/${id}/secret`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) { safeError(data.error || 'INTERNAL_ERROR'); return { ok: false, error: data.error }; }
      await loadPartner(id);
      return { ok: true };
    } catch { safeError('INTERNAL_ERROR'); return { ok: false, error: 'INTERNAL_ERROR' }; }
    finally { safeAction(false); }
  }, [loadPartner, safeAction, safeError]);

  return {
    partners, currentPartner, isLoading, isActionLoading, error,
    reload, loadPartner, createPartner, updatePartner, transitionStatus,
    archivePartner, runConnectionTest, saveSecret, deleteSecret,
    clearError: () => safeError(null), setCurrentPartner,
  };
}
