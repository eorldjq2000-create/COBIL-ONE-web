import React, { Suspense } from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import PermissionGuard from '@/components/PermissionGuard';
import MobileApprovalContent from './components/MobileApprovalContent';

export default function MobileApprovalPage() {
  return (
    <SubscriptionGuard moduleId="approval">
      <PermissionGuard permissionKey="canViewApproval">
        <Suspense fallback={<div className="p-8 text-center text-neutral-500">결재 로딩 중...</div>}>
          <MobileApprovalContent />
        </Suspense>
      </PermissionGuard>
    </SubscriptionGuard>
  );
}
