import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import EvaluationContent from "./components/EvaluationContent";

export default function HrEvaluationPage() {
  return (
    <SubscriptionGuard moduleId="hr">
      <EvaluationContent />
    </SubscriptionGuard>
  );
}
