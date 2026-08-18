import React, { Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import PermissionGuard from '@/components/PermissionGuard';
import { ApprovalClientWrapper } from "./components/ApprovalClientWrapper";

export default function ApprovalPage() {
  return (
    <SubscriptionGuard moduleId="approval">
      <PermissionGuard permissionKey="canViewApproval">
        <Suspense fallback={<div className="p-8 text-center text-gray-500">결재 모듈 로딩 중...</div>}>
          <ApprovalClientWrapper />
        </Suspense>
      </PermissionGuard>
    </SubscriptionGuard>
  );
}
