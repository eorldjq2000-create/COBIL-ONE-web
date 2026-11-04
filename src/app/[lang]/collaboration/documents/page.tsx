'use client';

import React, { Suspense } from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { useLanguage } from '@/contexts/LanguageContext';
import DocLibraryMain from '@/components/docs/DocLibraryMain';

function DocumentPageContent() {
  return <DocLibraryMain />;
}

export default function DocumentLibraryPage() {
  const { t } = useLanguage();

  return (
    <SubscriptionGuard moduleId="core">
      <Suspense
        fallback={
          <div className="p-12 text-center text-xs text-neutral-400">
            {t('문서함 로딩 중...')}
          </div>
        }
      >
        <DocumentPageContent />
      </Suspense>
    </SubscriptionGuard>
  );
}
