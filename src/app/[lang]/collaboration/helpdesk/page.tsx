'use client';

import React, { Suspense } from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { useLanguage } from '@/contexts/LanguageContext';
import HelpdeskMain from '@/components/helpdesk/HelpdeskMain';

function HelpdeskPageContent() {
  return <HelpdeskMain />;
}

export default function HelpdeskPage() {
  const { t } = useLanguage();

  return (
    <SubscriptionGuard moduleId="core">
      <Suspense
        fallback={
          <div className="p-12 text-center text-xs text-neutral-400">
            {t('헬프데스크 로딩 중...')}
          </div>
        }
      >
        <HelpdeskPageContent />
      </Suspense>
    </SubscriptionGuard>
  );
}
