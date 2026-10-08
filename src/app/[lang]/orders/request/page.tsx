import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import RequisitionContent from "./components/RequisitionContent";

export default function OrdersRequestPage() {
  return (
    <SubscriptionGuard feature="purchase">
      <RequisitionContent />
    </SubscriptionGuard>
  );
}
