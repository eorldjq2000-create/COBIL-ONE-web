import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import PurchaseOrdersContent from "./components/PurchaseOrdersContent";

export default function PurchaseOrdersPage() {
  return (
    <SubscriptionGuard feature="purchase">
      <PurchaseOrdersContent />
    </SubscriptionGuard>
  );
}
