'use client';

import { useReducer, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '@/lib/apiClient';
import { useEdiOutbound } from '@/hooks/scm/useEdiOutbound';
import {
  requestAsnPreview,
  requestAsnGenerate,
} from '@/components/sales/frames/SalesShipmentFrame.parts';
import type { ShipmentAsnRow } from '@/components/sales/frames/shipmentAsnRows.logic';
import {
  asnReducer,
  initialAsnState,
  idemKeyFor,
} from '@/components/SCM/edi/asnPreview.logic';

export function useAsnPreview(
  row: ShipmentAsnRow | null,
  open: boolean,
  canShip: boolean,
  onFinished: (kind: 'SENT') => void
) {
  const isMounted = useRef(true);
  const [state, dispatch] = useReducer(asnReducer, row, initialAsnState);
  const out = useEdiOutbound(null);
  const idemCacheRef = useRef<{ shipmentId: string; planHash: string; key: string } | null>(null);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const safeDispatch = useCallback((action: any) => {
    if (isMounted.current) {
      dispatch(action);
    }
  }, []);

  const loadPreview = useCallback(async () => {
    if (!row) return;
    safeDispatch({ type: 'PREVIEW_START' });
    try {
      const res = await requestAsnPreview(apiFetch, row.id);
      if (!isMounted.current) return;
      if (!res.ok) {
        safeDispatch({ type: 'PREVIEW_ERR', code: res.code || 'INTERNAL_ERROR' });
        return;
      }
      safeDispatch({ type: 'PREVIEW_OK', plan: res.data });
    } catch {
      safeDispatch({ type: 'PREVIEW_ERR', code: 'NETWORK_ERROR' });
    }
  }, [row, safeDispatch]);

  useEffect(() => {
    if (open && row) {
      loadPreview();
    }
  }, [open, row, loadPreview]);

  const ensureDoc = useCallback(async (currentPlan: any): Promise<string | null> => {
    if (state.docId) return state.docId;
    if (!row || !currentPlan) return null;

    try {
      const { key, cache } = idemKeyFor(
        idemCacheRef.current,
        row.id,
        currentPlan.plan_hash,
        () => crypto.randomUUID()
      );
      idemCacheRef.current = cache;

      const res = await requestAsnGenerate(apiFetch, {
        shipmentId: row.id,
        planHash: currentPlan.plan_hash,
        idemKey: key,
      });

      if (!isMounted.current) return null;

      if (!res.ok) {
        if (res.code === 'PREVIEW_STALE') {
          safeDispatch({ type: 'STALE' });
          await loadPreview();
          return null;
        }
        safeDispatch({ type: 'WORK_ERR', code: res.code || 'INTERNAL_ERROR' });
        return null;
      }

      const docId: string = res.data?.doc_id;
      safeDispatch({ type: 'GENERATED', docId });
      return docId;
    } catch {
      safeDispatch({ type: 'WORK_ERR', code: 'NETWORK_ERROR' });
      return null;
    }
  }, [row, state.docId, loadPreview, safeDispatch]);

  const sendNow = useCallback(async () => {
    if (state.phase !== 'READY' || !canShip) return;
    safeDispatch({ type: 'WORK_START' });

    const docId = await ensureDoc(state.plan);
    if (!docId) return;

    const res: any = await out.send(docId);
    if (!isMounted.current) return;

    if (res.ok) {
      safeDispatch({
        type: 'SEND_RESULT',
        outcome: {
          status: res.status,
          attempts: res.attempts,
          errorCode: res.error_code ?? null,
          mock: Boolean(res.mock),
        },
      });
      if (res.status === 'SENT') {
        onFinished('SENT');
      }
    } else {
      safeDispatch({ type: 'WORK_ERR', code: res.error || 'INTERNAL_ERROR' });
    }
  }, [state.phase, state.plan, canShip, ensureDoc, out, onFinished, safeDispatch]);

  const exportPortal = useCallback(async (format: 'xlsx' | 'csv' = 'xlsx') => {
    if (state.phase !== 'READY' || !canShip) return;
    safeDispatch({ type: 'WORK_START' });

    const docId = await ensureDoc(state.plan);
    if (!docId) return;

    const res: any = await out.portalExport(docId, format);
    if (!isMounted.current) return;

    if (res.ok) {
      safeDispatch({ type: 'PORTAL_EXPORTED' });
    } else {
      safeDispatch({ type: 'WORK_ERR', code: res.error || 'INTERNAL_ERROR' });
    }
  }, [state.phase, state.plan, canShip, ensureDoc, out, safeDispatch]);

  const portalDone = useCallback(async () => {
    if (state.phase !== 'READY' || !canShip) return;
    safeDispatch({ type: 'WORK_START' });

    const docId = await ensureDoc(state.plan);
    if (!docId) return;

    const res: any = await out.portalDone(docId);
    if (!isMounted.current) return;

    if (res.ok) {
      safeDispatch({ type: 'PORTAL_DONE' });
      onFinished('SENT');
    } else {
      safeDispatch({ type: 'WORK_ERR', code: res.error || 'INTERNAL_ERROR' });
    }
  }, [state.phase, state.plan, canShip, ensureDoc, out, onFinished, safeDispatch]);

  return {
    state,
    loadPreview,
    sendNow,
    exportPortal,
    portalDone,
  };
}
