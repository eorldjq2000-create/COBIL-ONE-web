import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import UnderConstruction from "@/components/UnderConstruction";

export default function OrdersCatchAllPage() {
  return (
    <SubscriptionGuard moduleId="scm">
      <UnderConstruction />
    </SubscriptionGuard>
  );
}
