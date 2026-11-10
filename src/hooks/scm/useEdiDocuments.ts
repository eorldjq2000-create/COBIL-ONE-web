'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { v2Fetch } from '@/lib/v2/client';
import { useAuth } from '@/contexts/AuthContext';
import { EdiDocumentItem, parseFilename } from '@/components/SCM/edi/ediInbox.logic';

export type EdiDocV2 = EdiDocumentItem & { row_version?: number; raw_file_id?: string | null };

function normalizeDoc(d: any): EdiDocV2 {
  if (!d) return d;
  return {
    doc_id: d.id || d.doc_id, partner_id: d.edi_partner_id || d.partner_id,
    direction: d.direction, status: d.status, po_number: d.partner_message_id || d.po_number,
    parsed: d.parsed, created_at: d.created_at, row_version: d.row_version,
    raw_file_id: d.raw_file_id, unmapped_count: d.unmapped_count,
    reject_reason: d.reject_reason, sales_order_id: d.sales_order_id, ...d,
  };
}

export function useEdiDocuments(initialDocId?: string | null) {
  const isMounted = useRef(true);
  const relinkRef = useRef<{ sig: string; key: string } | null>(null);
  const confirmRef = useRef<{ sig: string; key: string } | null>(null);
  const rejectRef = useRef<{ sig: string; key: string } | null>(null);
  const uploadRef = useRef<{ sig: string; key: string } | null>(null);
  const { appUser } = useAuth();
  const companyId = appUser?.company_code ?? undefined;

  const [documents, setDocuments] = useState<EdiDocV2[]>([]);
  const [currentDoc, setCurrentDoc] = useState<EdiDocV2 | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  const safeError = useCallback((v: string | null) => { if (isMounted.current) setError(v); }, []);
  const getHeaders = useCallback((extra?: Record<string, string>) => {
    const h: Record<string, string> = { ...extra };
    if (companyId) h['x-company-id'] = companyId;
    return h;
  }, [companyId]);

  const runAction = useCallback(async <T>(fn: () => Promise<T>): Promise<T | { ok: false; error: string }> => {
    if (isMounted.current) setIsActionLoading(true);
    safeError(null);
    try { return await fn(); }
    catch { safeError('INTERNAL_ERROR'); return { ok: false, error: 'INTERNAL_ERROR' }; }
    finally { if (isMounted.current) setIsActionLoading(false); }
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
      if (query.partner_id) sp.set('edi_partner_id', query.partner_id);
      if (query.status && !query.status.includes(',')) sp.set('status', query.status);
      if (query.offset !== undefined) sp.set('offset', String(query.offset));
      if (query.limit !== undefined) sp.set('limit', String(query.limit));

      const res = await apiFetch(`/api/v2/r/edi-documents?${sp.toString()}`, { headers: getHeaders() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = data.code ?? data.error ?? 'INTERNAL_ERROR';
        safeError(err);
        return { ok: false, error: err };
      }
      const raw = Array.isArray(data.rows) ? data.rows : Array.isArray(data.documents) ? data.documents : [];
      let list = raw.map(normalizeDoc);
      if (query.status?.includes(',')) {
        const set = new Set(query.status.split(','));
        list = list.filter((d: EdiDocV2) => set.has(d.status));
      }
      if (isMounted.current) {
        setDocuments((prev) => (append ? [...prev, ...list] : list));
        setNextCursor(data.next_cursor || null);
      }
      return { ok: true, documents: list, rows: list, next_cursor: data.next_cursor };
    } catch {
      safeError('INTERNAL_ERROR');
      return { ok: false, error: 'INTERNAL_ERROR' };
    } finally {
      if (isMounted.current) setIsLoading(false);
    }
  }, [getHeaders, safeError]);

  const loadDocument = useCallback(async (id: string) => {
    if (isMounted.current) setIsLoading(true);
    safeError(null);
    try {
      const res = await apiFetch(`/api/v2/r/edi-documents/${id}`, { headers: getHeaders() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { safeError(data.code ?? data.error ?? 'INTERNAL_ERROR'); return null; }
      const doc = normalizeDoc(data.document || data);
      if (isMounted.current) setCurrentDoc(doc);
      return doc;
    } catch {
      safeError('INTERNAL_ERROR');
      return null;
    } finally {
      if (isMounted.current) setIsLoading(false);
    }
  }, [getHeaders, safeError]);

  useEffect(() => {
    if (initialDocId) loadDocument(initialDocId);
    else setCurrentDoc(null);
  }, [initialDocId, loadDocument]);

  const relink = useCallback(async (id: string) => runAction(async () => {
    const p = `/api/v2/edi/documents/${id}/validate`;
    const b = JSON.stringify({ row_version: currentDoc?.row_version ?? 1 });
    const s = JSON.stringify(['POST', p, b]);
    if (!relinkRef.current || relinkRef.current.sig !== s) relinkRef.current = { sig: s, key: crypto.randomUUID() };
    try {
      const data = await v2Fetch<any>(p, { method: 'POST', headers: getHeaders({ 'Content-Type': 'application/json', 'Idempotency-Key': relinkRef.current.key }), body: b, companyId });
      relinkRef.current = null;
      if (isMounted.current && currentDoc?.doc_id === id) setCurrentDoc((prev) => (prev ? { ...prev, status: data?.status ?? prev.status } : null));
      return { ok: true, ...data };
    } catch (err: any) { const e = err?.code ?? err?.message ?? 'INTERNAL_ERROR'; safeError(e); return { ok: false, error: e }; }
  }), [runAction, getHeaders, currentDoc, safeError, companyId]);

  const confirm = useCallback(async (id: string) => runAction(async () => {
    const p = `/api/v2/edi/documents/${id}/confirm`;
    const b = JSON.stringify({ row_version: currentDoc?.row_version ?? 1 });
    const s = JSON.stringify(['POST', p, b]);
    if (!confirmRef.current || confirmRef.current.sig !== s) confirmRef.current = { sig: s, key: crypto.randomUUID() };
    try {
      const data = await v2Fetch<any>(p, { method: 'POST', headers: getHeaders({ 'Content-Type': 'application/json', 'Idempotency-Key': confirmRef.current.key }), body: b, companyId });
      confirmRef.current = null;
      if (isMounted.current && currentDoc?.doc_id === id) setCurrentDoc((prev) => (prev ? { ...prev, status: 'CONFIRMED', sales_order_id: data?.sales_order_id } : null));
      return { ok: true, ...data, status: 200 };
    } catch (err: any) { const e = err?.code ?? err?.message ?? 'INTERNAL_ERROR'; safeError(e); return { ok: false, error: e, status: err?.status }; }
  }), [runAction, getHeaders, currentDoc, safeError, companyId]);

  const reject = useCallback(async (id: string, reason: string) => runAction(async () => {
    const p = `/api/v2/r/edi-documents/${id}/cancel`;
    const b = JSON.stringify({ reason });
    const s = JSON.stringify(['POST', p, b]);
    if (!rejectRef.current || rejectRef.current.sig !== s) rejectRef.current = { sig: s, key: crypto.randomUUID() };
    try {
      const data = await v2Fetch<any>(p, { method: 'POST', headers: getHeaders({ 'Content-Type': 'application/json', 'Idempotency-Key': rejectRef.current.key }), body: b, companyId });
      rejectRef.current = null;
      if (isMounted.current && currentDoc?.doc_id === id) setCurrentDoc((prev) => (prev ? { ...prev, status: 'REJECTED', reject_reason: reason } : null));
      return { ok: true, ...data };
    } catch (err: any) { const e = err?.code ?? err?.message ?? 'INTERNAL_ERROR'; safeError(e); return { ok: false, error: e }; }
  }), [runAction, getHeaders, currentDoc, safeError, companyId]);

  const reopen = useCallback(async (_id: string) => ({ ok: false, error: 'NOT_SUPPORTED' }), []);

  const upload = useCallback(async (partnerId: string, file: File) => runAction(async () => {
    const fd = new FormData();
    fd.append('partner_id', partnerId);
    fd.append('file', file);
    const p = '/api/v2/edi/documents/receive';
    const s = JSON.stringify(['POST', p, partnerId, file?.name, file?.size, file?.lastModified]);
    if (!uploadRef.current || uploadRef.current.sig !== s) uploadRef.current = { sig: s, key: crypto.randomUUID() };
    try {
      const data = await v2Fetch<any>(p, { method: 'POST', headers: getHeaders({ 'Idempotency-Key': uploadRef.current.key }), body: fd, companyId });
      uploadRef.current = null;
      return { ok: true, ...data };
    } catch (err: any) { const e = err?.code ?? err?.message ?? 'INTERNAL_ERROR'; safeError(e); return { ok: false, error: e }; }
  }), [runAction, getHeaders, safeError, companyId]);

  const downloadRaw = useCallback(async (id: string) => runAction(async () => {
    const rawId = currentDoc?.raw_file_id;
    const url = rawId ? `/api/v2/files/${rawId}/download` : `/api/v2/r/edi-documents/${id}/raw`;
    const res = await apiFetch(url, { headers: getHeaders() });
    if (!res.ok) { const err = (await res.json().catch(() => ({}))).error ?? 'INTERNAL_ERROR'; safeError(err); return { ok: false, error: err }; }
    const blob = await res.blob();
    const fn = parseFilename(res.headers.get('Content-Disposition'), `${id}.edi`);
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl; a.download = fn;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(blobUrl);
    return { ok: true, filename: fn };
  }), [runAction, currentDoc, getHeaders, safeError]);

  return {
    documents, currentDoc, nextCursor, isLoading, isActionLoading, error,
    loadDocuments, loadDocument, relink, confirm, reject, reopen, upload, downloadRaw, setCurrentDoc,
  };
}