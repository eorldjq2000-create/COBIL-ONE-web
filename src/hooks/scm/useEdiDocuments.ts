'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { EdiDocumentItem, parseFilename } from '@/components/SCM/edi/ediInbox.logic';

export function useEdiDocuments(initialDocId?: string | null) {
  const isMounted = useRef(true);
  const confirmKeys = useRef<Record<string, string>>({});
  const [documents, setDocuments] = useState<EdiDocumentItem[]>([]);
  const [currentDoc, setCurrentDoc] = useState<EdiDocumentItem | null>(null);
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

  const postDoc = useCallback(async (id: string, action: string, body?: any, headers?: Record<string, string>) => {
    return runAction(async () => {
      const init: RequestInit = { method: 'POST', headers: { ...headers } };
      if (body) {
        init.headers = { ...init.headers, 'Content-Type': 'application/json' };
        init.body = JSON.stringify(body);
      }
      const res = await apiFetch(`/api/scm/edi/documents/${id}/${action}`, init);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = data.code ?? data.error ?? 'INTERNAL_ERROR';
        safeError(err);
        return { ok: false, error: err, ...data };
      }
      return { ok: true, ...data };
    });
  }, [runAction, safeError]);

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

  const relink = useCallback(async (id: string) => {
    const res = await postDoc(id, 'relink');
    if (res.ok && isMounted.current && currentDoc?.doc_id === id) {
      setCurrentDoc((prev) => (prev ? {
        ...prev, status: res.status ?? prev.status, unmapped_count: res.unmapped_count,
        parsed: prev.parsed ? { ...prev.parsed, lines: res.lines ?? prev.parsed.lines } : prev.parsed,
      } : null));
    }
    return res;
  }, [postDoc, currentDoc]);

  const confirm = useCallback(async (id: string) => {
    if (!confirmKeys.current[id]) confirmKeys.current[id] = crypto.randomUUID();
    const res = await postDoc(id, 'confirm', undefined, { 'Idempotency-Key': confirmKeys.current[id] });
    if (res.ok) {
      delete confirmKeys.current[id];
      if (isMounted.current && currentDoc?.doc_id === id) {
        setCurrentDoc((prev) => (prev ? { ...prev, status: 'CONFIRMED', sales_order_id: res.sales_order_id } : null));
      }
    }
    return res;
  }, [postDoc, currentDoc]);

  const reject = useCallback(async (id: string, reason: string) => {
    const res = await postDoc(id, 'reject', { reason });
    if (res.ok && isMounted.current && currentDoc?.doc_id === id) {
      setCurrentDoc((prev) => (prev ? { ...prev, status: 'REJECTED', reject_reason: reason } : null));
    }
    return res;
  }, [postDoc, currentDoc]);

  const reopen = useCallback(async (id: string) => {
    const res = await postDoc(id, 'reopen');
    if (!res.ok) return res;
    const relinkRes = await postDoc(id, 'relink');
    if (isMounted.current && currentDoc?.doc_id === id) {
      setCurrentDoc((prev) => (prev ? {
        ...prev, status: relinkRes.status || res.status || 'PARSED', unmapped_count: relinkRes.unmapped_count,
        parsed: prev.parsed ? { ...prev.parsed, lines: relinkRes.lines ?? prev.parsed.lines } : prev.parsed,
      } : null));
    }
    return { ok: true, ...res, relink: relinkRes };
  }, [postDoc, currentDoc]);

  const upload = useCallback(async (partnerId: string, file: File) => {
    return runAction(async () => {
      const fd = new FormData();
      fd.append('partner_id', partnerId);
      fd.append('file', file);
      const res = await apiFetch('/api/scm/edi/inbound', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = data.code ?? data.error ?? 'INTERNAL_ERROR';
        safeError(err);
        return { ok: false, error: err, ...data };
      }
      return { ok: true, ...data };
    });
  }, [runAction, safeError]);

  const downloadRaw = useCallback(async (id: string) => {
    return runAction(async () => {
      const res = await apiFetch(`/api/scm/edi/documents/${id}/raw`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const err = data.code ?? data.error ?? 'INTERNAL_ERROR';
        safeError(err);
        return { ok: false, error: err };
      }
      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition');
      const filename = parseFilename(disposition, `${id}.edi`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return { ok: true, filename };
    });
  }, [runAction, safeError]);

  return {
    documents, currentDoc, nextCursor, isLoading, isActionLoading, error,
    loadDocuments, loadDocument, relink, confirm, reject, reopen, upload, downloadRaw, setCurrentDoc,
  };
}
