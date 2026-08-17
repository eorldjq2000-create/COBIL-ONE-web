import React, { Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ScmFeed } from "./components/ScmFeed";

export default function ScmPage() {
  return (
    <SubscriptionGuard moduleId="scm">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">SCM 대시보드 로딩 중...</div>}>
        <ScmFeed />
      </Suspense>
    </SubscriptionGuard>
  );
}
