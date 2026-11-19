import { useState, useEffect, useRef, useCallback } from 'react';
import { v2Fetch, V2Error } from '@/lib/v2/client';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useTradeContext } from './TradeV2Provider';
import type { TradeAccessView } from './tradeDocList.logic';
import { newIdemKey } from './tradeUpload.logic';
import { LcRow, LcFormValues, validateLcForm, buildLcPatch, LcField } from './lcForm.logic';
import { uuid } from './tradeV2.schemas';
import {
  parseLcRows, parseLcSaved, LcApiError,
} from './lcRequests';

export type LcListStatus = 'loading' | 'ready' | 'error' | 'closed';
export type LcSaveResult =
  | { ok: true; row: LcRow | null }
  | { ok: false; fieldErrors?: Partial<Record<LcField, true>>; error?: LcApiError };

export function useLcRegistry(params: { access: TradeAccessView }) {
  const { access } = params;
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
      const data = await v2Fetch<{ rows?: unknown[]; lcs?: unknown[] }>('/api/v2/r/letter-of-credits');
      if (!aliveRef.current || seq !== seqRef.current) return;
      const parsed = parseLcRows(data);
      if (!parsed.ok) { setStatus('error'); return; }
      setRows(parsed.rows);
      setStatus('ready');
    } catch (err) {
      if (aliveRef.current && seq === seqRef.current) {
        const code = err instanceof V2Error ? String(err.status) : undefined;
        setStatus(code === '403' ? 'closed' : 'error');
        setErrorCode(code);
      }
    }
  }, [access.v]);

  useEffect(() => { reload(); }, [reload]);

  const { companyId } = useTradeContext();
  useV2Realtime(companyId, ['letter_of_credit'], reload);

  const save = useCallback(async (values: LcFormValues, editing: LcRow | null): Promise<LcSaveResult> => {
    if (!access.sw) return { ok: false, error: { code: 'FORBIDDEN' } };
    const v = validateLcForm(values);
    if (!v.ok) return { ok: false, fieldErrors: v.errors };
    const partyId = v.body.applicant;
    if (!uuid.safeParse(partyId).success) return { ok: false, fieldErrors: { applicant: true } };

    setBusy(true);
    try {
      if (editing) {
        const patch = buildLcPatch(editing, v.body);
        if (!patch) return { ok: true, row: editing };
        const v2Patch: Record<string, unknown> = {};
        if (patch.lc_number) v2Patch.lc_no = patch.lc_number;
        if (patch.currency) v2Patch.currency_code = patch.currency;
        if (patch.amount !== undefined) v2Patch.amount = String(patch.amount).trim();
        if (patch.expiry_date !== undefined) v2Patch.expires_on = patch.expiry_date;
        if (patch.applicant !== undefined) v2Patch.party_id = partyId;
        const res = await v2Fetch<unknown>(`/api/v2/r/letter-of-credits/${encodeURIComponent(editing.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(Object.keys(v2Patch).length > 0 ? { ...v2Patch, row_version: editing.rev } : patch),
        });
        const row = parseLcSaved(res);
        reload();
        return { ok: true, row };
      } else {
        const amountStr = String(v.body.amount ?? '').trim();
        if (!amountStr) return { ok: false, fieldErrors: { amount: true } };

        const sig = JSON.stringify(v.body);
        if (!idemRef.current || idemRef.current.sig !== sig) idemRef.current = { sig, key: newIdemKey() };
        const v2Body = {
          lc_no: v.body.lc_number,
          party_id: partyId,
          currency_code: v.body.currency,
          amount: amountStr,
          expires_on: v.body.expiry_date || null,
        };
        const res = await v2Fetch<unknown>('/api/v2/r/letter-of-credits', {
          method: 'POST',
          headers: { 'Idempotency-Key': idemRef.current.key },
          body: JSON.stringify(v2Body),
        });
        idemRef.current = null;
        const row = parseLcSaved(res);
        reload();
        return { ok: true, row };
      }
    } catch {
      return { ok: false, error: {} };
    } finally {
      if (aliveRef.current) setBusy(false);
    }
  }, [access.sw, reload]);

  const remove = useCallback(async (
    row: LcRow,
    reason = '사용자 취소'
  ): Promise<{ ok: true; result: 'archived' | 'deleted' } | { ok: false; error: LcApiError }> => {
    if (!access.sw) return { ok: false, error: { code: 'FORBIDDEN' } };
    setBusy(true);
    try {
      await v2Fetch(`/api/v2/r/letter-of-credits/${encodeURIComponent(row.id)}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      reload();
      return { ok: true, result: 'deleted' };
    } catch {
      return { ok: false, error: {} };
    } finally {
      if (aliveRef.current) setBusy(false);
    }
  }, [access.sw, reload]);

  const resetIdem = useCallback(() => { idemRef.current = null; }, []);

  return { rows, status, errorCode, busy, reload, save, remove, resetIdem };
}
