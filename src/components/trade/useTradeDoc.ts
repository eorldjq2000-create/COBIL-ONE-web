import { useState, useEffect, useRef, useCallback } from 'react';
import { useApiClient } from '@/lib/apiClient';
import { TradeAccessView, parseErrorCode } from './tradeDocList.logic';
import {
  DocView, Blocker, parseDocResponse, parseBlockers,
  buildEditBody, buildConfirmFieldBody, buildOverrideBody, buildBulkBody,
} from './tradeDocDetail.logic';
import {
  buildGetDocRequest, buildPatchFieldsRequest, buildConfirmRequest, buildDeleteRequest, buildVoidRequest,
  parseDeleteResponse, parseVoidResponse,
} from './tradeDetailRequests';

export function useTradeDoc(id: string, access: TradeAccessView, _role: string | undefined) {
  const apiFetch = useApiClient();
  const [doc, setDoc] = useState<DocView | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'notFound' | 'closed'>('loading');
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [blockers, setBlockers] = useState<Blocker[] | null>(null);
  const [deleted, setDeleted] = useState(false);

  const aliveRef = useRef(true);
  const seqRef = useRef(0);
  const busyRef = useRef(false);
  const docRef = useRef<DocView | null>(null);
  docRef.current = doc;

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const reload = useCallback(async () => {
    if (!access.v && !access.w) { setStatus('closed'); return; }
    const currentSeq = ++seqRef.current;
    setStatus('loading');
    setErrorCode(undefined);
    try {
      const req = buildGetDocRequest(id);
      const res = await apiFetch(req.url, req.init);
      if (!aliveRef.current || currentSeq !== seqRef.current) return;
      if (!res.ok) {
        let code: string | undefined;
        try { code = parseErrorCode(await res.json()); } catch { code = undefined; }
        setErrorCode(code);
        if (code === 'NOT_OPEN') setStatus('closed');
        else if (res.status === 404 || code === 'DOC_NOT_FOUND') setStatus('notFound');
        else setStatus('error');
        return;
      }
      const json = await res.json();
      if (!aliveRef.current || currentSeq !== seqRef.current) return;
      const parsed = parseDocResponse(json);
      if (parsed.ok) {
        setDoc(parsed.doc);
        setStatus('ready');
      } else setStatus('error');
    } catch {
      if (!aliveRef.current || currentSeq !== seqRef.current) return;
      setStatus('error');
    }
  }, [id, access.v, access.w, apiFetch]);

  useEffect(() => { reload(); }, [reload]);

  const patchFields = async (body: string): Promise<boolean> => {
    if (busyRef.current || !docRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setErrorCode(undefined);
    try {
      const req = buildPatchFieldsRequest(id, body);
      const res = await apiFetch(req.url, req.init);
      if (!aliveRef.current) return false;
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const code = parseErrorCode(json);
        setErrorCode(code);
        if (code === 'REV_CONFLICT') await reload();
        return false;
      }
      const parsed = parseDocResponse(json);
      if (parsed.ok) {
        setDoc(parsed.doc);
        if (json && Array.isArray((json as Record<string, unknown>).blockers)) {
          setBlockers(parseBlockers((json as Record<string, unknown>).blockers));
        }
        return true;
      }
      return false;
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  };

  const editField = (name: string, value: string | string[] | null) => docRef.current ? patchFields(buildEditBody(docRef.current.rev, name, value)) : Promise.resolve(false);
  const confirmField = (name: string) => docRef.current ? patchFields(buildConfirmFieldBody(docRef.current.rev, name)) : Promise.resolve(false);
  const overrideField = (name: string, reason: string) => docRef.current ? patchFields(buildOverrideBody(docRef.current.rev, name, reason)) : Promise.resolve(false);
  const bulkConfirm = () => docRef.current ? patchFields(buildBulkBody(docRef.current.rev)) : Promise.resolve(false);

  const confirm = async (opts?: { presentationDate?: string | null; docRefs?: Array<{ id: string; rev: number }> | null }): Promise<boolean> => {
    if (busyRef.current || !docRef.current || docRef.current.status !== 'EXTRACTED') return false;
    busyRef.current = true;
    setBusy(true);
    setErrorCode(undefined);
    try {
      const req = buildConfirmRequest(id, { rev: docRef.current.rev, presentationDate: opts?.presentationDate, docRefs: opts?.docRefs });
      const res = await apiFetch(req.url, req.init);
      if (!aliveRef.current) return false;
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const code = parseErrorCode(json);
        setErrorCode(code);
        if (code === 'CONFIRM_BLOCKED' && json && Array.isArray((json as Record<string, unknown>).blockers)) {
          setBlockers(parseBlockers((json as Record<string, unknown>).blockers));
        } else if (code === 'REV_CONFLICT') {
          await reload();
        }
        return false;
      }
      const parsed = parseDocResponse(json);
      if (parsed.ok) {
        setDoc(parsed.doc);
        setBlockers(null);
        return true;
      }
      return false;
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  };

  const remove = async (): Promise<boolean> => {
    if (busyRef.current || !docRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setErrorCode(undefined);
    try {
      const req = buildDeleteRequest(id);
      const res = await apiFetch(req.url, req.init);
      if (!aliveRef.current) return false;
      if (!res.ok) {
        setErrorCode(parseErrorCode(await res.json().catch(() => null)));
        return false;
      }
      const json = await res.json().catch(() => null);
      if (parseDeleteResponse(json)) {
        setDeleted(true);
        return true;
      }
      return false;
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  };

  const voidDoc = async (reason: string): Promise<boolean> => {
    if (busyRef.current || !docRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setErrorCode(undefined);
    try {
      const req = buildVoidRequest(id, reason);
      const res = await apiFetch(req.url, req.init);
      if (!aliveRef.current) return false;
      if (!res.ok) {
        setErrorCode(parseErrorCode(await res.json().catch(() => null)));
        return false;
      }
      const json = await res.json().catch(() => null);
      if (parseVoidResponse(json)) {
        await reload();
        return true;
      }
      return false;
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  };

  return {
    doc, status, errorCode, busy, blockers, deleted,
    editField, confirmField, overrideField, bulkConfirm, confirm, remove, voidDoc, reload,
  };
}
