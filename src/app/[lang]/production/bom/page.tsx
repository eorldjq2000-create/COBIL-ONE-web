import React from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import BomPageClient from './components/BomPageClient';

export default function ProductionBomPage() {
  return (
    <SubscriptionGuard moduleId="production">
      <BomPageClient />
    </SubscriptionGuard>
  );
}
