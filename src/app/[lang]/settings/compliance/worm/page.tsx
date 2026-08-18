import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import PermissionGuard from "@/components/PermissionGuard";
import WormComplianceContent from "./components/WormComplianceContent";

export default function EnterpriseCompliancePage() {
  return (
    <SubscriptionGuard moduleId="hr">
      <PermissionGuard permissionKey="canManageSettings" fallback={
        <div className="p-12 text-center text-red-500 font-bold bg-white dark:bg-neutral-900 rounded-3xl m-6 border border-red-200">
          접근 권한이 없습니다. 최고 관리자(Master/Admin)만 WORM 감사 로그를 조회할 수 있습니다.
        </div>
      }>
        <WormComplianceContent />
      </PermissionGuard>
    </SubscriptionGuard>
  );
}
