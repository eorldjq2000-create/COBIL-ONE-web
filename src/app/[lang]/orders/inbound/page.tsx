import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import InboundContent from "./components/InboundContent";

export default function CustomerInboundPage() {
  return (
    <SubscriptionGuard feature="purchase">
      <InboundContent />
    </SubscriptionGuard>
  );
}
