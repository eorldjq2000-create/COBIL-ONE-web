import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import EnterpriseApprovalContent from "./components/EnterpriseApprovalContent";

export default function EnterpriseApprovalPage() {
  return (
    <SubscriptionGuard moduleId="approval">
      <EnterpriseApprovalContent />
    </SubscriptionGuard>
  );
}
