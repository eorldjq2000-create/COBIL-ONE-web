import React, { Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import SalesClientWrapper from '@/components/sales/SalesClientWrapper';
import { useLanguage } from "@/contexts/LanguageContext";

// metadata could be added here if this was a server component, but we can just use the wrapper
export default function SalesPage({ params }: { params: { slug?: string[] } }) {
    const { t } = useLanguage();
  // slug is an array of path segments after /sales
  const slug = params?.slug?.[0] || 'dashboard';

  return (
    <SubscriptionGuard moduleId="sales">
      <Suspense fallback={<div className="p-8 text-center text-gray-500 font-bold">{t('로딩 중...')}</div>}>
        <SalesClientWrapper initialSlug={slug} />
      </Suspense>
    </SubscriptionGuard>
  );
}
