import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import AgingChartContent from "./components/AgingChartContent";

export default function AgingChartPage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <AgingChartContent />
    </SubscriptionGuard>
  );
}
