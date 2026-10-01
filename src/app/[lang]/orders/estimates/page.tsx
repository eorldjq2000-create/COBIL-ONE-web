import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import EstimatesContent from "./components/EstimatesContent";

export default function CustomerEstimatesPage() {
  return (
    <SubscriptionGuard feature="salesDocs">
      <EstimatesContent />
    </SubscriptionGuard>
  );
}
