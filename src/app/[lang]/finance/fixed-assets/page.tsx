import React from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import FixedAssetsContent from './components/FixedAssetsContent';

export default function FixedAssetsPage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <FixedAssetsContent />
    </SubscriptionGuard>
  );
}
