import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import MrpContent from "./components/MrpContent";

export default function ProductionMRPPage() {
  return (
    <SubscriptionGuard moduleId="production">
      <MrpContent />
    </SubscriptionGuard>
  );
}
