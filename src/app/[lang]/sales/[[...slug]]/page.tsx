import React, { Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import SalesClientWrapper from '@/components/sales/SalesClientWrapper';

// metadata could be added here if this was a server component, but we can just use the wrapper
export default async function SalesPage({ params }: { params: Promise<{ slug?: string[] }> }) {
  const resolvedParams = await params;
  const slug = resolvedParams?.slug?.[0] || 'dashboard';

  return (
    <SubscriptionGuard moduleId="sales">
      <Suspense fallback={<div className="p-8 text-center text-gray-500 font-bold">로딩 중...</div>}>
        <SalesClientWrapper initialSlug={slug} />
      </Suspense>
    </SubscriptionGuard>
  );
}
