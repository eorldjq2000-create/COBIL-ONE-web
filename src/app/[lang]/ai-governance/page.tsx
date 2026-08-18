import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import AiGovernanceContent from "./components/AiGovernanceContent";

export default function AiGovernancePage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <AiGovernanceContent />
    </SubscriptionGuard>
  );
}
