import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import RoutingContent from "./components/RoutingContent";

export default function ProductionRoutingPage() {
  return (
    <SubscriptionGuard moduleId="production">
      <RoutingContent />
    </SubscriptionGuard>
  );
}
