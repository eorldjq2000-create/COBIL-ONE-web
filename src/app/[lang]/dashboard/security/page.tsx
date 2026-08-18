import React, { Suspense } from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { SecurityControlContent } from "./components/SecurityControlContent";

export default function DashboardSecurityPage() {
  return (
    <SubscriptionGuard moduleId="core">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">로딩 중...</div>}>
        <SecurityControlContent />
      </Suspense>
    </SubscriptionGuard>
  );
}
