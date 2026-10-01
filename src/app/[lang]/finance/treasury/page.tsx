import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import TreasuryDashboardContent from "./components/TreasuryDashboardContent";

export default function TreasuryDashboardPage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <TreasuryDashboardContent />
    </SubscriptionGuard>
  );
}
