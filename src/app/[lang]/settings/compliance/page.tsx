import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import ComplianceContent from "./components/ComplianceContent";

export default function ComplianceSettingsPage() {
  return (
    <SubscriptionGuard moduleId="core">
      <ComplianceContent />
    </SubscriptionGuard>
  );
}
