'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { auth, db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { toast } from 'sonner';
import {
  fromServer,
  buildRelayPayload,
  canSaveRelay,
  relayErrorText,
  ServerRelayConfig,
  RelayForm,
} from '@/components/system/ediRelayForm.logic';
import { parseServerError } from '@/components/edi-setup-fees/setupFeeRows.logic';

export function useEdiRelaySettings() {
  const [server, setServer] = useState<ServerRelayConfig>({ enabled: false, hasUrl: false, hasSecret: false });
  const [form, setForm] = useState<RelayForm>({ enabled: false, urlInput: '', secretInput: '' });
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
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

  const fetchSettings = useCallback(async () => {
    if (mountedRef.current) setLoading(true);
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
      const res = await fetch('/api/admin/system-config?docId=global_apis', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (mountedRef.current && res.ok) {
        const s = fromServer(data);
        setServer(s);
        setForm((prev) => ({ ...prev, enabled: s.enabled }));
      }
    } catch {
      // ignore network errors
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const save = useCallback(async () => {
    if (saving) return;
    const { payload, changed } = buildRelayPayload(form, server);
    if (changed.length === 0) return;

    setSaving(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        toast.error('다시 로그인하세요');
        return;
      }
      const res = await fetch('/api/admin/system-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        const parsed = parseServerError(data.error || '');
        toast.error(relayErrorText(parsed.code, parsed.detail));
        return;
      }
      toast.success('저장했습니다');
      setForm((prev) => ({ ...prev, urlInput: '', secretInput: '' }));
      await fetchSettings();
    } catch {
      toast.error('저장하지 못했습니다');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }, [saving, form, server, fetchSettings]);

  const canSave = canSaveRelay(form, server, isSuperAdmin, saving);

  return {
    server,
    form,
    setForm,
    isSuperAdmin,
    loading,
    saving,
    canSave,
    save,
    reload: fetchSettings,
  };
}
