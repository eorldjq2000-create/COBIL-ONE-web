'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { isPortalClaim } from '@/lib/portal/portalClaim';
import { isPortalPagePath, portalLoginPath } from '@/lib/portal/portalRouteGuard.logic';
import { fetchPortalMe, portalLogout } from '@/lib/portal/client/portalApi';
import type { PortalMeResponse } from '@/lib/portal/client/types';

interface PortalContextValue {
  user: User | null;
  me: PortalMeResponse | null;
  loading: boolean;
  error: string | null;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
}

const PortalContext = createContext<PortalContextValue | null>(null);

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [me, setMe] = useState<PortalMeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const router = useRouter();
  const pathname = usePathname();

  const loadMe = useCallback(async () => {
    try {
      const data = await fetchPortalMe();
      setMe(data);
      setError(null);
    } catch {
      setMe(null);
    }
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await portalLogout();
    } catch {
      // ignore
    }
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    setUser(null);
    setMe(null);
    const loginTarget = portalLoginPath(pathname);
    router.replace(loginTarget);
  }, [pathname, router]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setMe(null);
        setLoading(false);
        return;
      }

      try {
        const idTokenResult = await fbUser.getIdTokenResult();
        const hasPortalClaim = isPortalClaim(idTokenResult.claims);

        if (!hasPortalClaim) {
          // Block internal staff token from accessing portal
          await signOut(auth);
          setUser(null);
          setMe(null);
          setError('NOT_PORTAL_ACCOUNT');
          setLoading(false);
          const loginTarget = portalLoginPath(pathname);
          router.replace(loginTarget);
          return;
        }

        setUser(fbUser);
        const meData = await fetchPortalMe();
        setMe(meData);
        setError(null);
      } catch {
        setUser(null);
        setMe(null);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [pathname, router]);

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
      refreshMe: loadMe,
      logout: handleLogout,
    }),
    [user, me, loading, error, loadMe, handleLogout]
  );

  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) {
    throw new Error('usePortal must be used within a PortalProvider');
  }
  return ctx;
}
