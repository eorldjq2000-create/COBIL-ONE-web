import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import ContractsContent from "./components/ContractsContent";

export default function HrContractsPage() {
  return (
    <SubscriptionGuard moduleId="hr">
      <ContractsContent />
    </SubscriptionGuard>
  );
}
