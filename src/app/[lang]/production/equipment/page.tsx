import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import EquipmentContent from "./components/EquipmentContent";

export default function PredictiveMaintenancePage() {
  return (
    <SubscriptionGuard moduleId="production">
      <EquipmentContent />
    </SubscriptionGuard>
  );
}
