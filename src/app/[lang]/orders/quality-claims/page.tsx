import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import QualityClaimsContent from "./components/QualityClaimsContent";

export default function CustomerQualityClaimsPage() {
  return (
    <SubscriptionGuard feature="qualityClaims">
      <QualityClaimsContent />
    </SubscriptionGuard>
  );
}
