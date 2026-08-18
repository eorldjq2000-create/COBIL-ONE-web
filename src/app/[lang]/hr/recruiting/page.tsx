import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import RecruitingContent from "./components/RecruitingContent";

export default function HrRecruitingPage() {
  return (
    <SubscriptionGuard moduleId="hr">
      <RecruitingContent />
    </SubscriptionGuard>
  );
}
