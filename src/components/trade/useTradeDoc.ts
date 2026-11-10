import { useState, useEffect, useCallback } from 'react';
import { v2Fetch, V2Error } from '@/lib/v2/client';
import type { TradeAccessView } from './tradeDocList.logic';

export interface TradeDocDetail {
  id: string;
  row_version?: number;
  document_no: string;
  trade_type: string;
  document_type: string;
  file_object_id: string | null;
  status: string;
  created_at: string | number;
}

export function useTradeDoc(id: string, access: TradeAccessView, _role?: string | null) {
  const [doc, setDoc] = useState<TradeDocDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'notFound' | 'closed'>('loading');
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [deleted, setDeleted] = useState(false);

  const reload = useCallback(async () => {
    if (!access.v && !access.w) {
      setStatus('closed');
      return;
    }
    setStatus('loading');
    setErrorCode(undefined);
    try {
      const data = await v2Fetch<TradeDocDetail>(`/api/v2/r/trade-documents/${encodeURIComponent(id)}`);
      setDoc(data);
      setStatus('ready');
    } catch (err) {
      if (err instanceof V2Error && err.status === 404) {
        setStatus('notFound');
      } else {
        const code = err instanceof V2Error ? String(err.status) : undefined;
        setStatus(code === '403' ? 'closed' : 'error');
        setErrorCode(code);
      }
    }
  }, [id, access.v, access.w]);

  useEffect(() => {
    reload();
  }, [reload]);

  const remove = useCallback(async (reason = '사용자 취소') => {
    setBusy(true);
    try {
      await v2Fetch(`/api/v2/r/trade-documents/${encodeURIComponent(id)}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setDeleted(true);
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  }, [id]);

  const extract = useCallback(async (consent = true) => {
    setBusy(true);
    try {
      await v2Fetch(`/api/v2/trade/documents/${encodeURIComponent(id)}/extract`, {
        method: 'POST',
        body: JSON.stringify({
          row_version: doc?.row_version ?? 1,
          consent,
          provider_notice_version: '2026-11-01',
        }),
      });
      await reload();
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  }, [id, doc?.row_version, reload]);

  const review = useCallback(async (fields: { currency_code: string; amount: string; quantity: string }, lcId?: string) => {
    setBusy(true);
    try {
      const body: Record<string, unknown> = { row_version: doc?.row_version ?? 1, fields };
      if (lcId) body.letter_of_credit_id = lcId;
      await v2Fetch(`/api/v2/trade/documents/${encodeURIComponent(id)}/review`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      await reload();
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  }, [id, doc?.row_version, reload]);

  return {
    doc,
    status,
    errorCode,
    busy,
    deleted,
    remove,
    extract,
    review,
    reload,
  };
}
