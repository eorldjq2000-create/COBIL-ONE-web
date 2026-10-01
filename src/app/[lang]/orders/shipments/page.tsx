import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import ShipmentsContent from "./components/ShipmentsContent";

export default function CustomerShipmentsPage() {
  return (
    <SubscriptionGuard feature="salesDocs">
      <ShipmentsContent />
    </SubscriptionGuard>
  );
}
