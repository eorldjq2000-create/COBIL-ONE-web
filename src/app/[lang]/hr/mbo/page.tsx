import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import MboContent from "./components/MboContent";

export default function EnterpriseHrMboPage() {
  return (
    <SubscriptionGuard moduleId="hr">
      <MboContent />
    </SubscriptionGuard>
  );
}
