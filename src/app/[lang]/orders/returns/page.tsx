import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import ReturnsContent from "./components/ReturnsContent";

export default function CustomerReturnsPage() {
  return (
    <SubscriptionGuard feature="purchase">
      <ReturnsContent />
    </SubscriptionGuard>
  );
}
