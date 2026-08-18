import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import HrInsurancesContent from "./components/HrInsurancesContent";

export default function HrInsurancesPage() {
  return (
    <SubscriptionGuard moduleId="hr">
      <HrInsurancesContent />
    </SubscriptionGuard>
  );
}
