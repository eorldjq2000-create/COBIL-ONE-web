import React, { Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import GeneralLedgerFrame from "@/components/finance/GeneralLedgerFrame";
import { GeneralLedgerHeader } from "./components/GeneralLedgerHeader";

export default function GeneralLedgerPage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <div className="p-8 max-w-7xl mx-auto space-y-6">
        <GeneralLedgerHeader />
        <Suspense fallback={<div className="p-4 text-sm text-neutral-500">로딩 중...</div>}>
          <GeneralLedgerFrame />
        </Suspense>
      </div>
    </SubscriptionGuard>
  );
}

