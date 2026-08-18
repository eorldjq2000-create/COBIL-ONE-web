import React, { Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { FinanceSkeleton } from "./components/FinanceSkeleton";
import { FinanceClientWrapper } from "./components/FinanceClientWrapper";

export default function FinancePage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <Suspense fallback={<FinanceSkeleton />}>
        <FinanceClientWrapper />
      </Suspense>
    </SubscriptionGuard>
  );
}
