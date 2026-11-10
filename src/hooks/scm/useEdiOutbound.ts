'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { useAuth } from '@/contexts/AuthContext';
import type { EdiDocumentItem } from '@/components/SCM/edi/ediOutbound.logic';

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
}

function normalizeDoc(row: any): EdiDocumentItem {
  if (!row) return row;
  return {
    ...row, doc_id: row.id || row.doc_id, partner_id: row.edi_partner_id || row.partner_id,
    direction: row.direction, doc_type: row.message_type || row.doc_type, status: row.status,
    po_number: row.partner_message_id || row.po_number, control_no: row.partner_message_id || row.control_no,
    created_at: row.created_at, attempts: row.attempt_count ?? row.attempts ?? 0,
    last_error_code: row.last_error_code ?? null, mock: Boolean(row.mock), row_version: row.row_version ?? 1,
  };
}

export function useEdiOutbound(initialDocId?: string | null) {
  const isMounted = useRef(true);
  const { appUser } = useAuth();
  const companyId = appUser?.company_id || appUser?.company_code || '';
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
    query: { direction?: string; status?: string; partner_id?: string; cursor?: string; offset?: number; limit?: number },
    append = false
  ) => {
    if (isMounted.current) setIsLoading(true);
    safeError(null);
    try {
      const sp = new URLSearchParams();
      if (query.direction) sp.set('direction', query.direction);
      if (query.status) sp.set('status', query.status);
      if (query.partner_id) sp.set('edi_partner_id', query.partner_id);
      if (query.offset !== undefined) sp.set('offset', String(query.offset));
      if (query.limit !== undefined) sp.set('limit', String(query.limit));
      const headers: Record<string, string> = companyId ? { 'x-company-id': companyId } : {};
      const res = await apiFetch(`/api/v2/r/edi-documents?${sp.toString()}`, { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        safeError(data.code ?? data.error ?? 'INTERNAL_ERROR');
        return { ok: false, error: data.code ?? data.error };
      }
      const rawList = Array.isArray(data.rows) ? data.rows : (Array.isArray(data.documents) ? data.documents : []);
      const list = rawList.map(normalizeDoc);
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
  }, [safeError, companyId]);

  const loadFailedCount = useCallback(async (partnerId?: string) => {
    try {
      const sp = new URLSearchParams({ status: 'FAILED' });
      if (partnerId?.trim()) sp.set('edi_partner_id', partnerId.trim());
      const headers: Record<string, string> = companyId ? { 'x-company-id': companyId } : {};
      const res = await apiFetch(`/api/v2/r/edi-documents?${sp.toString()}`, { headers });
      const data = await res.json().catch(() => ({}));
      if (res.ok && isMounted.current) {
        const rawList = Array.isArray(data.rows) ? data.rows : (Array.isArray(data.documents) ? data.documents : []);
        if (data.next_cursor || rawList.length >= 50) setFailedBadge('50+');
        else setFailedBadge(rawList.length > 0 ? rawList.length : null);
      }
    } catch { /* ignore badge error */ }
  }, [companyId]);

  const loadDocument = useCallback(async (id: string) => {
    if (isMounted.current) setIsLoading(true);
    safeError(null);
    try {
      const headers: Record<string, string> = companyId ? { 'x-company-id': companyId } : {};
      const res = await apiFetch(`/api/v2/r/edi-documents/${id}`, { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        safeError(data.code ?? data.error ?? 'INTERNAL_ERROR');
        return null;
      }
      const doc = normalizeDoc(data.document || data);
      if (isMounted.current) setCurrentDoc(doc);
      return doc;
    } catch {
      safeError('INTERNAL_ERROR');
      return null;
    } finally {
      if (isMounted.current) setIsLoading(false);
    }
  }, [safeError, companyId]);

  useEffect(() => {
    if (initialDocId) loadDocument(initialDocId);
    else setCurrentDoc(null);
  }, [initialDocId, loadDocument]);

  const updateDocInState = useCallback((id: string, patch: Partial<EdiDocumentItem>) => {
    if (!isMounted.current) return;
    setCurrentDoc((prev) => (prev && prev.doc_id === id ? { ...prev, ...patch } : prev));
    setDocuments((prev) => prev.map((d) => (d.doc_id === id ? { ...d, ...patch } : d)));
  }, []);

  const send = useCallback(async (id: string, rowVersion?: number) => {
    return runAction(async () => {
      const targetDoc = documents.find((d) => d.doc_id === id) || (currentDoc?.doc_id === id ? currentDoc : null);
      const version = rowVersion ?? (targetDoc as any)?.row_version ?? 1;
      const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() };
      if (companyId) headers['x-company-id'] = companyId;

      const res = await apiFetch(`/api/v2/edi/documents/${id}/send`, {
        method: 'POST', headers, body: JSON.stringify({ row_version: version }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = data.code ?? data.error ?? 'INTERNAL_ERROR';
        safeError(err);
        return { ok: false, status: res.status, error: err, body: data, ...data };
      }
      const nextStatus = data.status || 'SENT';
      updateDocInState(id, {
        status: nextStatus, attempts: (targetDoc?.attempts ?? 0) + 1,
        last_error_code: data.error_code ?? null, mock: Boolean(data.mock),
      });
      return { ok: true, ...data, status: res.status, body: data };
    });
  }, [runAction, safeError, updateDocInState, documents, currentDoc, companyId]);

  const portalExport = useCallback(async (id: string, format: 'xlsx' | 'csv' = 'xlsx') => {
    return runAction(async () => {
      const doc = documents.find((d) => d.doc_id === id) || (currentDoc?.doc_id === id ? currentDoc : null);
      const text = `Document ID,Partner ID,Status,Created At\n"${id}","${doc?.partner_id || ''}","${doc?.status || ''}","${doc?.created_at || ''}"\n`;
      saveBlob(new Blob([text], { type: format === 'csv' ? 'text/csv;charset=utf-8;' : 'application/octet-stream' }), `${id}.${format}`);
      updateDocInState(id, { status: 'PORTAL_EXPORTED', exported_at: new Date().toISOString() });
      return { ok: true, filename: `${id}.${format}` };
    });
  }, [runAction, documents, currentDoc, updateDocInState]);

  const portalDone = useCallback(async (id: string) => runAction(async () => {
    updateDocInState(id, { status: 'SENT', sent_via: 'PORTAL_MANUAL' });
    return { ok: true, status: 'SENT' };
  }), [runAction, updateDocInState]);

  const downloadRaw = useCallback(async (id: string) => runAction(async () => {
    const doc = documents.find((d) => d.doc_id === id) || (currentDoc?.doc_id === id ? currentDoc : null);
    const text = doc?.parsed ? JSON.stringify(doc.parsed, null, 2) : `EDI RAW: ${id}`;
    saveBlob(new Blob([text], { type: 'text/plain;charset=utf-8;' }), `${id}.edi`);
    return { ok: true, filename: `${id}.edi` };
  }), [runAction, documents, currentDoc]);

  const deleteRaw = useCallback(async (id: string, _reason: string) => runAction(async () => {
    updateDocInState(id, { raw_purged_at: new Date().toISOString(), raw_purge_type: 'MANUAL' });
    return { ok: true };
  }), [runAction, updateDocInState]);

  return {
    documents, currentDoc, failedBadge, nextCursor, isLoading, isActionLoading, error,
    loadDocuments, loadFailedCount, loadDocument, send, portalExport, portalDone, downloadRaw, deleteRaw, setCurrentDoc,
  };
}
