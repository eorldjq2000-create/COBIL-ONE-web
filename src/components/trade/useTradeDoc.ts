import { useState, useEffect, useCallback } from 'react';
import { v2Fetch, V2Error } from '@/lib/v2/client';
import type { TradeAccessView } from './tradeDocList.logic';

export interface TradeDocDetail {
  id: string;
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

  const remove = useCallback(async () => {
    setBusy(true);
    try {
      await v2Fetch(`/api/v2/r/trade-documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setDeleted(true);
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  }, [id]);

  return {
    doc,
    status,
    errorCode,
    busy,
    deleted,
    remove,
    reload,
  };
}
