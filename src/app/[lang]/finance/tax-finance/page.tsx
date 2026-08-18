import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import TaxFinanceContent from "./components/TaxFinanceContent";

export default function TaxFinancePage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <TaxFinanceContent />
    </SubscriptionGuard>
  );
}
