"use client";

import React, { Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useLanguage } from "@/contexts/LanguageContext";
import { ScmFeed } from "./components/ScmFeed";

export default function ScmPage() {
  const { t } = useLanguage();
  return (
    <SubscriptionGuard moduleId="scm">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">{t('SCM 대시보드 로딩 중...')}</div>}>
        <ScmFeed />
      </Suspense>
    </SubscriptionGuard>
  );
}
