'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { auth, db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { toast } from 'sonner';
import { SetupFeeRow, FeeState } from '@/lib/ediSetupFeePolicy';
import { parseServerError, errorTextFor } from '@/components/edi-setup-fees/setupFeeRows.logic';

export function useEdiSetupFees() {
  const [rows, setRows] = useState<SetupFeeRow[]>([]);
  const [counts, setCounts] = useState<{ queue: number; anomaly: number }>({ queue: 0, anomaly: 0 });
  const [truncated, setTruncated] = useState(false);
  const [view, setView] = useState<'queue' | 'anomaly' | 'all'>('queue');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) {
      if (mountedRef.current) setIsSuperAdmin(false);
      return;
    }
    const unsub = onSnapshot(doc(db, 'Admins', user.uid), (snap) => {
      if (mountedRef.current) {
        setIsSuperAdmin(snap.exists() && snap.data()?.superAdmin === true);
      }
    });
    return () => unsub();
  }, []);

  const fetchFees = useCallback(async (currentView: 'queue' | 'anomaly' | 'all') => {
    if (mountedRef.current) {
      setLoading(true);
      setError(null);
    }
    try {
      const user = auth.currentUser;
      if (!user) {
        if (mountedRef.current) setLoading(false);
        return;
      }
      const token = await user.getIdToken();
      if (!token) {
        if (mountedRef.current) setLoading(false);
        return;
      }

      const res = await fetch(`/api/admin/edi-setup-fees?view=${currentView}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!mountedRef.current) return;

      if (!res.ok) {
        const parsed = parseServerError(data.error || '');
        setError(errorTextFor(parsed.code));
        return;
      }

      setRows(data.rows || []);
      setCounts(data.counts || { queue: 0, anomaly: 0 });
      setTruncated(Boolean(data.truncated));
    } catch {
      if (mountedRef.current) {
        setError('처리하지 못했습니다');
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchFees(view);
  }, [view, fetchFees]);

  const reload = useCallback(() => {
    return fetchFees(view);
  }, [fetchFees, view]);

  const changeState = useCallback(
    async (
      row: SetupFeeRow,
      targetState: FeeState,
      opts?: { note?: string; reason?: string }
    ) => {
      const key = `${row.company_code}/${row.partner_id}`;
      if (busyKey === key) return;
      if (mountedRef.current) setBusyKey(key);

      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) {
          toast.error('다시 로그인하세요');
          return;
        }

        const body: Record<string, any> = { state: targetState };
        if (opts?.note !== undefined) body.note = opts.note;
        if (opts?.reason !== undefined) body.reason = opts.reason;

        const res = await fetch(
          `/api/admin/edi-setup-fees/${encodeURIComponent(row.company_code)}/${encodeURIComponent(row.partner_id)}`,
          {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(body),
          }
        );

        const data = await res.json();
        if (!res.ok) {
          const parsed = parseServerError(data.error || '');
          toast.error(errorTextFor(parsed.code));
          return;
        }

        if (data.changed) {
          const successMsg =
            targetState === 'PAID'
              ? '입금 확인 처리되었습니다'
              : targetState === 'BILLED'
              ? '청구함으로 변경되었습니다'
              : '되돌림 처리되었습니다';
          toast.success(successMsg);
        } else {
          toast.info('이미 같은 상태입니다');
        }
        await reload();
      } catch {
        toast.error('처리하지 못했습니다');
      } finally {
        if (mountedRef.current) {
          setBusyKey(null);
        }
      }
    },
    [busyKey, reload]
  );

  return {
    rows,
    counts,
    truncated,
    view,
    setView,
    loading,
    error,
    isSuperAdmin,
    busyKey,
    changeState,
    reload,
  };
}
