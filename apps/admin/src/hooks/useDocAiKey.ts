'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { auth, db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { toast } from 'sonner';
import {
  statusFromMasked,
  parseAdminErrorCode,
  docAiErrorText,
} from '@/components/system/docAiKeyForm.logic';

export interface UseDocAiKeyReturn {
  isSuperAdmin: boolean;
  loading: boolean;
  busy: boolean;
  hasKey: boolean;
  hasPrev: boolean;
  docAiReady: boolean;
  submitKey: (key: string) => Promise<boolean>;
  discardPrev: () => Promise<boolean>;
  setDocAiReady: (next: boolean) => Promise<boolean>;
}

async function postAdminJson(url: string, body: unknown) {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

export function useDocAiKey(): UseDocAiKeyReturn {
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [hasKey, setHasKey] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [docAiReady, setDocAiReadyState] = useState(false);
  const mountedRef = useRef(true);
  const busyRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) {
      if (mountedRef.current) setIsSuperAdmin(false);
      return;
    }
    const unsub = onSnapshot(doc(db, 'Admins', user.uid), (snap) => {
      if (mountedRef.current) setIsSuperAdmin(snap.exists() && snap.data()?.superAdmin === true);
    });
    return () => unsub();
  }, []);

  const fetchState = useCallback(async () => {
    try {
      const user = auth.currentUser;
      if (!user) return;
      const token = await user.getIdToken();
      if (!token) return;

      const [cfgRes, flagRes] = await Promise.all([
        fetch('/api/admin/system-config?docId=global_apis', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/admin/feature-flags/global', { headers: { Authorization: `Bearer ${token}` } }),
      ]);

      if (mountedRef.current) {
        if (cfgRes.ok) {
          const cfgData = await cfgRes.json();
          const { hasKey: hk, hasPrev: hp } = statusFromMasked(cfgData);
          setHasKey(hk);
          setHasPrev(hp);
        }
        if (flagRes.ok) {
          const flagData = await flagRes.json();
          setDocAiReadyState(flagData?.flags?.isDocAiReady === true);
        }
      }
    } catch {
      // ignore network errors
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  const submitKey = useCallback(async (key: string): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      const { ok, json } = await postAdminJson('/api/admin/doc-ai-key', { action: 'set', key });
      if (!ok) {
        toast.error(docAiErrorText(parseAdminErrorCode(json)));
        return false;
      }
      toast.success(json.changed === false ? '같은 키라 바뀐 것이 없습니다' : '전용 키를 저장했습니다');
      await fetchState();
      return true;
    } catch {
      toast.error('처리 중 오류가 발생했습니다');
      return false;
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }, [fetchState]);

  const discardPrev = useCallback(async (): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      const { ok, json } = await postAdminJson('/api/admin/doc-ai-key', { action: 'discard_prev' });
      if (!ok) {
        toast.error(docAiErrorText(parseAdminErrorCode(json)));
        return false;
      }
      toast.success('이전 키를 폐기했습니다');
      await fetchState();
      return true;
    } catch {
      toast.error('처리 중 오류가 발생했습니다');
      return false;
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }, [fetchState]);

  const setDocAiReady = useCallback(async (next: boolean): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      const { ok, status, json } = await postAdminJson('/api/admin/feature-flags/global', { isDocAiReady: next });
      if (!ok) {
        toast.error(status === 403 ? '최고관리자만 바꿀 수 있습니다' : docAiErrorText(parseAdminErrorCode(json)));
        return false;
      }
      setDocAiReadyState(next);
      toast.success(next ? '사내 문서 AI 를 켰습니다' : '사내 문서 AI 를 껐습니다');
      await fetchState();
      return true;
    } catch {
      toast.error('처리 중 오류가 발생했습니다');
      return false;
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }, [fetchState]);

  return { isSuperAdmin, loading, busy, hasKey, hasPrev, docAiReady, submitKey, discardPrev, setDocAiReady };
}
