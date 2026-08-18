import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import MpsContent from "./components/MpsContent";

export default function EnterpriseMpsPage() {
  return (
    <SubscriptionGuard moduleId="production">
      <MpsContent />
    </SubscriptionGuard>
  );
}
