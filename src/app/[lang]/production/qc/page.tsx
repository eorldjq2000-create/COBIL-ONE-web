import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import QmsDashboardView from "@/components/qms/QmsDashboardView";

export default function QualityControlPage() {
  return (
    <SubscriptionGuard moduleId="production">
      <QmsDashboardView />
    </SubscriptionGuard>
  );
}
