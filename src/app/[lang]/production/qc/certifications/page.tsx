import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import CertificationView from "@/components/certifications/CertificationView";

export default function CertificationsPage() {
  return (
    <SubscriptionGuard feature="qualityControl">
      <CertificationView />
    </SubscriptionGuard>
  );
}
