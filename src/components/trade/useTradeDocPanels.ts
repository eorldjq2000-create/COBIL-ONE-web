import { useState, useEffect, useRef, useCallback } from 'react';
import { useApiClient } from '@/lib/apiClient';
import { TradeAccessView, parseErrorCode, buildLcListRequest, parseLcListResponse } from './tradeDocList.logic';
import { DocView } from './tradeDocDetail.logic';
import {
  buildFileUrlRequest, buildTrackingRequest, buildDocsByLcRequest,
  buildLcCheckRequest, buildLcCheckSaveRequest,
  parseFileUrlResponse, parseTrackingResponse, parseDocsByLc, parseLcCheckResponse, isYmd,
} from './tradeDetailRequests';

export interface FileState { url: string | null; mime: string | null; status: 'idle' | 'loading' | 'ready' | 'error'; }
export interface LcCheckState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  items: Array<{ rule: string; docValue: string; lcValue: string; result: 'MATCH' | 'CANDIDATE' | 'UNVERIFIABLE'; note: string }>;
  counts: { match: number; candidate: number; unverifiable: number };
  usesUnconfirmed: boolean;
  errorCode?: string;
  docRefs?: Array<{ id: string; rev: number }>;
}

export function useTradeDocPanels(doc: DocView | null, access: TradeAccessView) {
  const apiFetch = useApiClient();
  const [files, setFiles] = useState<FileState[]>([]);
  const fileCacheRef = useRef<Array<{ url: string; mime: string; expiresAt: number } | null>>([]);
  const [lcState, setLcState] = useState<LcCheckState>({
    status: 'idle', items: [], counts: { match: 0, candidate: 0, unverifiable: 0 }, usesUnconfirmed: false,
  });
  const [lcDocs, setLcDocs] = useState<Array<{ id: string; docType: string; status: string; keyValue: string }>>([]);
  const [lcNumber, setLcNumber] = useState<string | null>(null);
  const lcSnapshotRef = useRef<{ lcRev: number; docRev: number } | null>(null);

  const [tracking, setTracking] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'error';
    data?: { blNumber: string; cargMtNo: string; prcsStts: string; vessel: string | null; carrier: string | null };
    errorCode?: string; errorMessage?: string;
  }>({ status: 'idle' });

  const lcSeqRef = useRef(0);

  useEffect(() => {
    if (!doc) { setFiles([]); fileCacheRef.current = []; return; }
    setFiles(doc.files.map((_, i) => {
      const c = fileCacheRef.current[i];
      return c && c.expiresAt - Date.now() > 30000 ? { url: c.url, mime: c.mime, status: 'ready' } : { url: null, mime: null, status: 'idle' };
    }));
  }, [doc?.id, doc?.files.length]);

  const loadFile = useCallback(async (n: number) => {
    if (!doc || n < 0 || n >= doc.files.length) return;
    const cached = fileCacheRef.current[n];
    if (cached && cached.expiresAt - Date.now() > 30000) {
      setFiles((prev) => prev.map((f, i) => (i === n ? { url: cached.url, mime: cached.mime, status: 'ready' } : f)));
      return;
    }
    setFiles((prev) => prev.map((f, i) => (i === n ? { ...f, status: 'loading' } : f)));
    try {
      const req = buildFileUrlRequest(doc.id, n);
      const res = await apiFetch(req.url, req.init);
      if (!res.ok) throw new Error();
      const parsed = parseFileUrlResponse(await res.json());
      if (!parsed.ok) throw new Error();
      fileCacheRef.current[n] = { url: parsed.url, mime: parsed.mime, expiresAt: Date.now() + 300000 };
      setFiles((prev) => prev.map((f, i) => (i === n ? { url: parsed.url, mime: parsed.mime, status: 'ready' } : f)));
    } catch {
      setFiles((prev) => prev.map((f, i) => (i === n ? { ...f, status: 'error' } : f)));
    }
  }, [doc, apiFetch]);

  useEffect(() => {
    if (!doc?.lc_id || !access.v) return;
    let active = true;
    (async () => {
      try {
        const [docsRes, lcRes] = await Promise.all([
          apiFetch(buildDocsByLcRequest(doc.lc_id!).url),
          apiFetch(buildLcListRequest().url),
        ]);
        if (!active) return;
        if (docsRes.ok) {
          const parsed = parseDocsByLc(await docsRes.json());
          if (active && parsed.ok) setLcDocs(parsed.docs);
        }
        if (lcRes.ok) {
          const parsed = parseLcListResponse(await lcRes.json());
          if (active && parsed.ok) {
            const found = parsed.lcs.find((l) => l.id === doc.lc_id);
            setLcNumber(found ? found.lcNumber : null);
          }
        }
      } catch { /* ignore */ }
    })();
    return () => { active = false; };
  }, [doc?.lc_id, access.v, apiFetch]);

  const runLcCheck = useCallback(async (opts?: { presentationDate?: string | null; withOthers?: boolean }) => {
    if (!doc || !doc.lc_id || !access.v) return;
    const pDate = opts?.presentationDate?.trim() || null;
    if (pDate && !isYmd(pDate)) return;
    const curSeq = ++lcSeqRef.current;
    setLcState((prev) => ({ ...prev, status: 'loading', errorCode: undefined }));
    try {
      const req = buildLcCheckRequest(doc.id, {
        lcId: doc.lc_id, presentationDate: pDate, includeDocIds: opts?.withOthers === false ? [] : null,
      });
      const res = await apiFetch(req.url, req.init);
      if (curSeq !== lcSeqRef.current) return;
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setLcState((prev) => ({ ...prev, status: 'error', errorCode: parseErrorCode(json) }));
        return;
      }
      const parsed = parseLcCheckResponse(json);
      if (curSeq !== lcSeqRef.current) return;
      if (parsed.ok) {
        lcSnapshotRef.current = { lcRev: parsed.value.lcRev, docRev: parsed.value.docRev };
        setLcState({
          status: 'ready', items: parsed.value.items, counts: parsed.value.counts,
          usesUnconfirmed: parsed.value.usesUnconfirmed,
          docRefs: parsed.value.docRefs.map((r) => ({ id: r.id, rev: r.rev })),
        });
      } else {
        setLcState((prev) => ({ ...prev, status: 'error' }));
      }
    } catch {
      if (curSeq === lcSeqRef.current) setLcState((prev) => ({ ...prev, status: 'error' }));
    }
  }, [doc, access.v, apiFetch]);

  const saveLcCheck = useCallback(async (opts?: { presentationDate?: string | null; withOthers?: boolean }): Promise<boolean> => {
    if (!doc || !doc.lc_id || !access.sw || doc.status !== 'CONFIRMED' || !lcSnapshotRef.current) return false;
    const pDate = opts?.presentationDate?.trim() || null;
    if (pDate && !isYmd(pDate)) return false;
    try {
      const req = buildLcCheckSaveRequest(doc.id, {
        lcId: doc.lc_id, presentationDate: pDate, includeDocIds: opts?.withOthers === false ? [] : null,
        docRev: doc.rev, expectedLcRev: lcSnapshotRef.current.lcRev, requestId: crypto.randomUUID(),
      });
      const res = await apiFetch(req.url, req.init);
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        setLcState((prev) => ({ ...prev, errorCode: parseErrorCode(errJson) }));
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }, [doc, access.sw, apiFetch]);

  const loadTracking = useCallback(async () => {
    if (!doc || doc.doc_type !== 'BL' || doc.status !== 'CONFIRMED' || !access.v) return;
    setTracking({ status: 'loading' });
    try {
      const req = buildTrackingRequest(doc.id);
      const res = await apiFetch(req.url, req.init);
      if (res.status === 429) {
        const retryAfter = res.headers.get('Retry-After');
        setTracking({ status: 'error', errorCode: 'RATE_LIMITED', errorMessage: retryAfter ? `${retryAfter}s` : undefined });
        return;
      }
      if (!res.ok) {
        setTracking({ status: 'error', errorCode: parseErrorCode(await res.json().catch(() => null)) });
        return;
      }
      const parsed = parseTrackingResponse(await res.json().catch(() => null));
      if (parsed.ok) setTracking({ status: 'ready', data: parsed });
      else setTracking({ status: 'error' });
    } catch {
      setTracking({ status: 'error' });
    }
  }, [doc, access.v, apiFetch]);

  return {
    files, loadFile, lcState, lcDocs, lcNumber, runLcCheck, saveLcCheck, tracking, loadTracking,
  };
}
