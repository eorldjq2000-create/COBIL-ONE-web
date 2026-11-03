import { useState, useEffect, useRef, useCallback } from 'react';
import { useApiClient } from '@/lib/apiClient';
import type { TradeAccessView } from './tradeDocList.logic';
import { newIdemKey } from './tradeUpload.logic';
import { LcRow, LcFormValues, validateLcForm, buildLcPatch, LcField } from './lcForm.logic';
import {
  buildLcRowsRequest, buildLcCreateRequest, buildLcUpdateRequest, buildLcDeleteRequest,
  parseLcRows, parseLcSaved, parseLcDeleted, parseLcError, LcApiError,
} from './lcRequests';

export type LcListStatus = 'loading' | 'ready' | 'error' | 'closed';
export type LcSaveResult =
  | { ok: true; row: LcRow | null }
  | { ok: false; fieldErrors?: Partial<Record<LcField, true>>; error?: LcApiError };

async function readError(res: Response): Promise<LcApiError> {
  try { return parseLcError(await res.json()); } catch { return {}; }
}

export function useLcRegistry(params: { access: TradeAccessView }) {
  const { access } = params;
  const apiFetch = useApiClient();
  const [rows, setRows] = useState<LcRow[]>([]);
  const [status, setStatus] = useState<LcListStatus>(access.v ? 'loading' : 'closed');
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const aliveRef = useRef(true);
  const seqRef = useRef(0);
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const reload = useCallback(async () => {
    if (!access.v) { setStatus('closed'); return; }
    const seq = ++seqRef.current;
    setStatus('loading');
    setErrorCode(undefined);
    try {
      const req = buildLcRowsRequest();
      const res = await apiFetch(req.url, req.init);
      if (!aliveRef.current || seq !== seqRef.current) return;
      if (!res.ok) {
        const err = await readError(res);
        if (!aliveRef.current || seq !== seqRef.current) return;
        setStatus(err.code === 'NOT_OPEN' ? 'closed' : 'error');
        setErrorCode(err.code);
        return;
      }
      const parsed = parseLcRows(await res.json());
      if (!aliveRef.current || seq !== seqRef.current) return;
      if (!parsed.ok) { setStatus('error'); return; }
      setRows(parsed.rows);
      setStatus('ready');
    } catch {
      if (aliveRef.current && seq === seqRef.current) setStatus('error');
    }
  }, [access.v, apiFetch]);

  useEffect(() => { reload(); }, [reload]);

  const save = useCallback(async (values: LcFormValues, editing: LcRow | null): Promise<LcSaveResult> => {
    if (!access.sw) return { ok: false, error: { code: 'FORBIDDEN' } };
    const v = validateLcForm(values);
    if (!v.ok) return { ok: false, fieldErrors: v.errors };
    let req: { url: string; init: RequestInit };
    if (editing) {
      const patch = buildLcPatch(editing, v.body);
      if (!patch) return { ok: true, row: editing };
      req = buildLcUpdateRequest(editing.id, patch);
    } else {
      const sig = JSON.stringify(v.body);
      if (!idemRef.current || idemRef.current.sig !== sig) idemRef.current = { sig, key: newIdemKey() };
      req = buildLcCreateRequest(v.body, idemRef.current.key);
    }
    setBusy(true);
    try {
      const res = await apiFetch(req.url, req.init);
      if (!res.ok) return { ok: false, error: await readError(res) };
      const row = parseLcSaved(await res.json());
      if (!editing) idemRef.current = null;
      reload();
      return { ok: true, row };
    } catch {
      return { ok: false, error: {} };
    } finally {
      if (aliveRef.current) setBusy(false);
    }
  }, [access.sw, apiFetch, reload]);

  const remove = useCallback(async (row: LcRow): Promise<{ ok: true; result: 'archived' | 'deleted' } | { ok: false; error: LcApiError }> => {
    if (!access.sw) return { ok: false, error: { code: 'FORBIDDEN' } };
    setBusy(true);
    try {
      const req = buildLcDeleteRequest(row.id);
      const res = await apiFetch(req.url, req.init);
      if (!res.ok) return { ok: false, error: await readError(res) };
      const result = parseLcDeleted(await res.json());
      reload();
      return result ? { ok: true, result } : { ok: false, error: {} };
    } catch {
      return { ok: false, error: {} };
    } finally {
      if (aliveRef.current) setBusy(false);
    }
  }, [access.sw, apiFetch, reload]);

  const resetIdem = useCallback(() => { idemRef.current = null; }, []);

  return { rows, status, errorCode, busy, reload, save, remove, resetIdem };
}
