import React, { Suspense } from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { YearCloseFrame } from '@/components/finance/yearClose';

export default function YearClosePage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <div className="mx-auto max-w-7xl p-6 sm:p-8">
        <Suspense
          fallback={
            <div className="flex h-64 items-center justify-center rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-neutral-300 border-t-blue-600" />
            </div>
          }
        >
          <YearCloseFrame />
        </Suspense>
      </div>
    </SubscriptionGuard>
  );
}
