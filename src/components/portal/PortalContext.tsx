'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/lib/v2/supabase';
import { getAccessToken, signOut } from '@/lib/v2/auth';
import { isPortalPagePath, portalLoginPath } from '@/lib/portal/portalRouteGuard.logic';
import type { PortalMeResponse } from '@/lib/portal/client/types';

export interface PortalContextValue {
  user: User | null;
  me: (PortalMeResponse & Record<string, any>) | null;
  loading: boolean;
  error: string | null;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
}

const PortalContext = createContext<PortalContextValue | null>(null);

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [me, setMe] = useState<(PortalMeResponse & Record<string, any>) | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const router = useRouter();
  const pathname = usePathname();

  const loadMe = useCallback(async (tokenOverride?: string) => {
    try {
      let token = tokenOverride;
      if (!token) {
        token = (await getAccessToken()) ?? undefined;
      }
      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      const res = await fetch('/api/v2/portal/me', { headers });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          try {
            await signOut();
          } catch {
            // ignore
          }
          setUser(null);
          setMe(null);
          setError('NOT_PORTAL_ACCOUNT');
          return;
        }
        throw new Error('FAILED_TO_LOAD_PORTAL_PROFILE');
      }
      const data = await res.json();
      const normalizedMe: PortalMeResponse & Record<string, any> = {
        name: data.name || data.party_name || '',
        email: data.email || '',
        client_name: data.client_name || data.party_name || '',
        seller: data.seller || { name: data.company_name || '' },
        settings: data.settings || { show_ledger: true },
        ...data,
      };
      setMe(normalizedMe);
      setError(null);
    } catch {
      setMe(null);
      setError('FAILED_TO_LOAD_PROFILE');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await signOut();
    } catch {
      // ignore
    }
    setUser(null);
    setMe(null);
    const loginTarget = portalLoginPath(pathname);
    router.replace(loginTarget);
  }, [pathname, router]);

  useEffect(() => {
    let unsubscribe = () => {};
    try {
      const auth = getSupabaseClient().auth;
      const { data } = auth.onAuthStateChange(async (_event, session) => {
        if (!session?.user) {
          setUser(null);
          setMe(null);
          setLoading(false);
          return;
        }
        setUser(session.user);
        await loadMe(session.access_token);
      });
      unsubscribe = () => data.subscription.unsubscribe();

      void auth.getSession().then(async ({ data: initial }) => {
        if (!initial?.session?.user) {
          setUser(null);
          setMe(null);
          setLoading(false);
          return;
        }
        setUser(initial.session.user);
        await loadMe(initial.session.access_token);
      }).catch(() => {
        setLoading(false);
      });
    } catch {
      setLoading(false);
    }

    return () => unsubscribe();
  }, [loadMe]);

  // Route protection for portal
  useEffect(() => {
    if (loading) return;

    const isLoginRoute = pathname?.endsWith('/portal/login') || pathname === '/portal/login';
    const isPortalRoute = isPortalPagePath(pathname);

    if (isPortalRoute && !isLoginRoute && (!user || !me)) {
      const loginTarget = portalLoginPath(pathname);
      router.replace(loginTarget);
    } else if (isLoginRoute && user && me) {
      const langMatch = pathname?.match(/^\/([a-z]{2})(?:\/|$)/);
      const prefix = langMatch ? `/${langMatch[1]}` : '/ko';
      router.replace(`${prefix}/portal`);
    }
  }, [loading, user, me, pathname, router]);

  const value = useMemo<PortalContextValue>(
    () => ({
      user,
      me,
      loading,
      error,
      refreshMe: () => loadMe(),
      logout: handleLogout,
    }),
    [user, me, loading, error, loadMe, handleLogout]
  );

  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) {
    return {
      user: null,
      me: null,
      loading: false,
      error: null,
      refreshMe: async () => {},
      logout: async () => {},
    } as PortalContextValue;
  }
  return ctx;
}
