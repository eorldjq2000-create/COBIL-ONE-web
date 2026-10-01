import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import InboundInspectContent from "./components/InboundInspectContent";

export default function InboundInspectPage() {
  return (
    <SubscriptionGuard feature="purchase">
      <InboundInspectContent />
    </SubscriptionGuard>
  );
}
