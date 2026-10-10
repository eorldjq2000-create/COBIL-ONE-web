'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { canViewEdi } from '@/components/SCM/edi/ediAccess.logic';
import EdiInbox from '@/components/SCM/edi/EdiInbox';

export default function EdiOrdersPage() {
  const { t } = useLanguage();
  const { appUser, loading } = useAuth();

  if (loading) {
    return (
      <div className="p-8 animate-pulse text-xs text-neutral-400">
        {t('불러오는 중...')}
      </div>
    );
  }

  if (!canViewEdi(appUser)) {
    return (
      <main className="w-full max-w-[1200px] mx-auto p-4 md:p-8">
        <div className="p-12 text-center text-red-500 font-bold bg-white dark:bg-zinc-900 rounded-3xl border border-red-200">
          {t('권한이 없습니다')}
        </div>
      </main>
    );
  }

  return (
    <main className="w-full max-w-[1200px] mx-auto p-4 md:p-8 min-h-screen">
      <EdiInbox />
    </main>
  );
}
