import React from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import CrpContainer from '@/components/production/crp/CrpContainer';

export default function CrpPage() {
  return (
    <SubscriptionGuard moduleId="production">
      <div className="mx-auto max-w-7xl p-6">
        <CrpContainer />
      </div>
    </SubscriptionGuard>
  );
}
