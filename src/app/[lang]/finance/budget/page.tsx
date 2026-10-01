import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import EnterpriseBudgetContent from "./components/EnterpriseBudgetContent";

export default function EnterpriseBudgetPage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <EnterpriseBudgetContent />
    </SubscriptionGuard>
  );
}
