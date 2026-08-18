import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import QcContent from "./components/QcContent";

export default function QualityControlPage() {
  return (
    <SubscriptionGuard moduleId="production">
      <QcContent />
    </SubscriptionGuard>
  );
}
