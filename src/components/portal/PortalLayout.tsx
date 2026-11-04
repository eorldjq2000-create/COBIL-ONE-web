'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import { usePortal } from './PortalContext';
import { PortalHeader } from './PortalHeader';
import { PortalBottomNav } from './PortalBottomNav';
import { Loader2 } from 'lucide-react';

export function PortalLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  const { loading, user } = usePortal();
  const pathname = usePathname();

  const isLoginRoute = pathname?.endsWith('/portal/login') || pathname === '/portal/login';

  if (loading && !isLoginRoute && !user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-neutral-950">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin mb-3" />
        <p className="text-xs text-neutral-500 font-medium">{t('로딩 중...')}</p>
      </div>
    );
  }

  if (isLoginRoute) {
    return (
      <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 flex flex-col justify-center">
        {children}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 flex flex-col">
      <PortalHeader />
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-10">
        {children}
      </main>
      <PortalBottomNav />
    </div>
  );
}
