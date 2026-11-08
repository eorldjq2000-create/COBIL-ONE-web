import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import type { CompatibleUser } from './compatibleUser';
import type { AppUser } from './types';
import { isPublicPage } from './routePolicy';

export function useRouteProtection(currentUser: CompatibleUser | null, appUser: AppUser | null, loading: boolean, error: Error | null = null) {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (loading || error || isPublicPage(pathname)) return;
    const lang = pathname?.match(/^\/(ko|en|ja|zh)(?:\/|$)/)?.[1] ?? 'ko';
    if (!currentUser) { router.replace(`/${lang}/login`); return; }
    if (!appUser && !pathname?.endsWith('/join-company')) router.replace(`/${lang}/join-company`);
  }, [currentUser, appUser, loading, pathname, router, error]);
}
