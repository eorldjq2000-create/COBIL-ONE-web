'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';

export interface ActiveUserPresence {
  uid: string;
  userName: string;
  userEmail: string;
  editingTarget?: string;
  lastActive: number;
}

interface LockHolder {
  memberId: string;
  user_id: string;
  userName: string;
  tabId: string;
  updated_at: number;
}

interface LockApiResponse {
  ok?: boolean;
  acquired?: boolean;
  lockedByOther?: boolean;
  lock?: LockHolder | null;
  takenOverBy?: string | null;
}

const HEARTBEAT_MS = 15_000;
const TAB_KEY = 'cobil:edit_tab_id';

function getOrCreateTabId(): string {
  if (typeof window === 'undefined') return 'tab-ssr';
  try {
    const existing = window.sessionStorage.getItem(TAB_KEY);
    if (existing && existing.length >= 4) return existing;
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(TAB_KEY, created);
    return created;
  } catch {
    return `tab-${Date.now()}`;
  }
}

export function useRealtimePresence(docId: string, _currentUser: unknown) {
  const { session, me } = useAuth();
  const token = session?.access_token ?? '';
  const companyId = me?.currentCompanyId ?? '';
  const [holder, setHolder] = useState<LockHolder | null>(null);
  const [isLockedByOthers, setIsLockedByOthers] = useState(false);
  const [takenOverBy, setTakenOverBy] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tabIdRef = useRef<string>('');
  const wasOwnerRef = useRef(false);

  const postLock = useCallback(
    async (action: 'acquire' | 'heartbeat' | 'release', force = false, keepalive = false): Promise<LockApiResponse | null> => {
      if (!docId || !token || !companyId) return null;
      const tabId = tabIdRef.current || (tabIdRef.current = getOrCreateTabId());
      const res = await fetch('/api/v2/edit-locks', {
        method: 'POST',
        keepalive,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'x-company-id': companyId,
        },
        body: JSON.stringify({
          action,
          resourceKey: docId,
          tabId,
          ...(action === 'acquire' && force ? { force: true } : {}),
        }),
      });
      if (!res.ok) return null;
      return (await res.json().catch(() => null)) as LockApiResponse | null;
    },
    [docId, token, companyId],
  );

  const applyResponse = useCallback((data: LockApiResponse | null) => {
    if (!data?.ok) return;
    if (data.takenOverBy) {
      wasOwnerRef.current = false;
      setTakenOverBy(data.takenOverBy);
    } else if (wasOwnerRef.current && !data.acquired && data.lockedByOther && data.lock) {
      wasOwnerRef.current = false;
      setTakenOverBy(data.lock.userName);
    } else if (data.acquired) {
      wasOwnerRef.current = true;
      setTakenOverBy(null);
    }
    setHolder(data.lock ?? null);
    setIsLockedByOthers(Boolean(data.lockedByOther));
  }, []);

  useEffect(() => {
    if (!docId || !token || !companyId) {
      setHolder(null);
      setIsLockedByOthers(false);
      setTakenOverBy(null);
      wasOwnerRef.current = false;
      return;
    }

    let cancelled = false;
    tabIdRef.current = getOrCreateTabId();

    const syncAcquire = async () => {
      try {
        const res = await postLock('acquire', false);
        if (!cancelled) applyResponse(res);
      } catch {
        // non-blocking
      }
    };

    void syncAcquire();
    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const action = wasOwnerRef.current ? 'heartbeat' : 'acquire';
          const res = await postLock(action, false);
          if (!cancelled) applyResponse(res);
        } catch {
          // ignore transient error
        }
      })();
    }, HEARTBEAT_MS);

    const onPageHide = () => {
      if (wasOwnerRef.current) {
        void postLock('release', false, true).catch(() => {});
      }
    };
    window.addEventListener('pagehide', onPageHide);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('pagehide', onPageHide);
      if (wasOwnerRef.current) {
        wasOwnerRef.current = false;
        void postLock('release', false, true).catch(() => {});
      }
    };
  }, [docId, token, companyId, postLock, applyResponse]);

  const takeOverLock = useCallback(async () => {
    if (!docId || !token || !companyId || busy) return false;
    setBusy(true);
    try {
      const res = await postLock('acquire', true);
      applyResponse(res);
      return Boolean(res?.acquired);
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  }, [docId, token, companyId, busy, postLock, applyResponse]);

  const refreshLock = useCallback(async () => {
    const res = await postLock(wasOwnerRef.current ? 'heartbeat' : 'acquire', false).catch(() => null);
    applyResponse(res);
  }, [postLock, applyResponse]);

  const otherEditors: ActiveUserPresence[] =
    isLockedByOthers && holder
      ? [
          {
            uid: holder.user_id,
            userName: holder.userName,
            userEmail: '',
            editingTarget: docId,
            lastActive: holder.updated_at,
          },
        ]
      : [];

  return {
    activeUsers: otherEditors,
    otherEditors,
    isLockedByOthers,
    holder,
    takenOverBy,
    busy,
    available: Boolean(docId && token && companyId),
    takeOverLock,
    refreshLock,
  };
}
