import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import ShadowTrackerContent from "./components/ShadowTrackerContent";

export default function ShadowTrackerPage() {
  return (
    <SubscriptionGuard moduleId="production">
      <ShadowTrackerContent />
    </SubscriptionGuard>
  );
}
