'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { parseFilename } from '@/components/SCM/edi/ediInbox.logic';
import type { EdiDocumentItem } from '@/components/SCM/edi/ediOutbound.logic';

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function useEdiOutbound(initialDocId?: string | null) {
  const isMounted = useRef(true);
  const [documents, setDocuments] = useState<EdiDocumentItem[]>([]);
  const [currentDoc, setCurrentDoc] = useState<EdiDocumentItem | null>(null);
  const [failedBadge, setFailedBadge] = useState<string | number | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  const safeError = useCallback((v: string | null) => { if (isMounted.current) setError(v); }, []);

  const runAction = useCallback(async <T>(fn: () => Promise<T>): Promise<T | { ok: false; error: string }> => {
    if (isMounted.current) setIsActionLoading(true);
    safeError(null);
    try {
      return await fn();
    } catch {
      safeError('INTERNAL_ERROR');
      return { ok: false, error: 'INTERNAL_ERROR' };
    } finally {
      if (isMounted.current) setIsActionLoading(false);
    }
  }, [safeError]);

  const loadDocuments = useCallback(async (
    query: { direction?: string; status?: string; partner_id?: string; cursor?: string },
    append = false
  ) => {
    if (isMounted.current) setIsLoading(true);
    safeError(null);
    try {
      const sp = new URLSearchParams();
      if (query.direction) sp.set('direction', query.direction);
      if (query.status) sp.set('status', query.status);
      if (query.partner_id) sp.set('partner_id', query.partner_id);
      if (query.cursor) sp.set('cursor', query.cursor);

      const res = await apiFetch(`/api/scm/edi/documents?${sp.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        safeError(data.code ?? data.error ?? 'INTERNAL_ERROR');
        return { ok: false, error: data.code ?? data.error };
      }
      const list = Array.isArray(data.documents) ? data.documents : [];
      if (isMounted.current) {
        setDocuments((prev) => (append ? [...prev, ...list] : list));
        setNextCursor(data.next_cursor || null);
      }
      return { ok: true, documents: list, next_cursor: data.next_cursor };
    } catch {
      safeError('INTERNAL_ERROR');
      return { ok: false, error: 'INTERNAL_ERROR' };
    } finally {
      if (isMounted.current) setIsLoading(false);
    }
  }, [safeError]);

  const loadFailedCount = useCallback(async (partnerId?: string) => {
    try {
      const sp = new URLSearchParams({ status: 'PARSE_FAILED,FAILED,GIVE_UP' });
      if (partnerId?.trim()) sp.set('partner_id', partnerId.trim());
      const res = await apiFetch(`/api/scm/edi/documents?${sp.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && isMounted.current) {
        const list = Array.isArray(data.documents) ? data.documents : [];
        if (data.next_cursor || list.length >= 50) setFailedBadge('50+');
        else setFailedBadge(list.length > 0 ? list.length : null);
      }
    } catch { /* ignore badge error */ }
  }, []);

  const loadDocument = useCallback(async (id: string) => {
    if (isMounted.current) setIsLoading(true);
    safeError(null);
    try {
      const res = await apiFetch(`/api/scm/edi/documents/${id}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        safeError(data.code ?? data.error ?? 'INTERNAL_ERROR');
        return null;
      }
      const doc = data.document || data;
      if (isMounted.current) setCurrentDoc(doc);
      return doc;
    } catch {
      safeError('INTERNAL_ERROR');
      return null;
    } finally {
      if (isMounted.current) setIsLoading(false);
    }
  }, [safeError]);

  useEffect(() => {
    if (initialDocId) loadDocument(initialDocId);
    else setCurrentDoc(null);
  }, [initialDocId, loadDocument]);

  const updateDocInState = useCallback((id: string, patch: Partial<EdiDocumentItem>) => {
    if (!isMounted.current) return;
    setCurrentDoc((prev) => (prev && prev.doc_id === id ? { ...prev, ...patch } : prev));
    setDocuments((prev) => prev.map((d) => (d.doc_id === id ? { ...d, ...patch } : d)));
  }, []);

  const send = useCallback(async (id: string) => {
    return runAction(async () => {
      const res = await apiFetch(`/api/scm/edi/documents/${id}/send`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = data.code ?? data.error ?? 'INTERNAL_ERROR';
        safeError(err);
        return { ok: false, error: err, ...data };
      }
      updateDocInState(id, {
        status: data.status, attempts: data.attempts,
        last_error_code: data.error_code ?? null, mock: Boolean(data.mock),
      });
      return { ok: true, ...data };
    });
  }, [runAction, safeError, updateDocInState]);

  const downloadBlob = useCallback(async (path: string, fallbackName: string) => {
    return runAction(async () => {
      const res = await apiFetch(path);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        safeError(data.code ?? data.error ?? 'INTERNAL_ERROR');
        return { ok: false, error: data.code ?? data.error };
      }
      const blob = await res.blob();
      const filename = parseFilename(res.headers.get('Content-Disposition'), fallbackName);
      saveBlob(blob, filename);
      return { ok: true, filename };
    });
  }, [runAction, safeError]);

  const portalExport = useCallback(async (id: string, format: 'xlsx' | 'csv' = 'xlsx') => {
    const res = await downloadBlob(`/api/scm/edi/documents/${id}/portal-export?format=${format}`, `${id}.${format}`);
    if (res.ok) updateDocInState(id, { status: 'PORTAL_EXPORTED', exported_at: new Date().toISOString() });
    return res;
  }, [downloadBlob, updateDocInState]);

  const portalDone = useCallback(async (id: string) => {
    return runAction(async () => {
      const res = await apiFetch(`/api/scm/edi/documents/${id}/portal-done`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        safeError(data.code ?? data.error ?? 'INTERNAL_ERROR');
        return { ok: false, error: data.code ?? data.error };
      }
      updateDocInState(id, { status: 'SENT', sent_via: 'PORTAL_MANUAL' });
      return { ok: true, ...data };
    });
  }, [runAction, safeError, updateDocInState]);

  const downloadRaw = useCallback(async (id: string) => {
    return downloadBlob(`/api/scm/edi/documents/${id}/raw`, `${id}.edi`);
  }, [downloadBlob]);

  const deleteRaw = useCallback(async (id: string, reason: string) => {
    return runAction(async () => {
      const init = { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) };
      const res = await apiFetch(`/api/scm/edi/documents/${id}/raw`, init);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        safeError(data.code ?? data.error ?? 'INTERNAL_ERROR');
        return { ok: false, error: data.code ?? data.error };
      }
      updateDocInState(id, { raw_purged_at: new Date().toISOString(), raw_purge_type: 'MANUAL' });
      return { ok: true, ...data };
    });
  }, [runAction, safeError, updateDocInState]);

  return {
    documents, currentDoc, failedBadge, nextCursor, isLoading, isActionLoading, error,
    loadDocuments, loadFailedCount, loadDocument, send, portalExport, portalDone, downloadRaw, deleteRaw, setCurrentDoc,
  };
}
