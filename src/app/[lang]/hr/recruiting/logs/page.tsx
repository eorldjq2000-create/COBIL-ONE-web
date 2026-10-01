import React from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import RecruitingLogsContent from "./components/RecruitingLogsContent";

export default function AuditLogsPage() {
  return (
    <SubscriptionGuard moduleId="hr">
      <RecruitingLogsContent />
    </SubscriptionGuard>
  );
}
