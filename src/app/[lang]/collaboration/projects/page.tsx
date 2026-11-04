'use client';

import React, { Suspense } from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { useLanguage } from '@/contexts/LanguageContext';
import ProjectMain from '@/components/projects/ProjectMain';

function ProjectPageContent() {
  return <ProjectMain />;
}

export default function ProjectsPage() {
  const { t } = useLanguage();

  return (
    <SubscriptionGuard moduleId="core">
      <Suspense
        fallback={
          <div className="p-12 text-center text-xs text-neutral-400">
            {t('프로젝트 불러오는 중...')}
          </div>
        }
      >
        <ProjectPageContent />
      </Suspense>
    </SubscriptionGuard>
  );
}
