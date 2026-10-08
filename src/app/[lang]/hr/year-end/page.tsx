import React from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import YearEndContent from './components/YearEndContent';

export default function YearEndPage() {
  return (
    <SubscriptionGuard moduleId="hr">
      <YearEndContent />
    </SubscriptionGuard>
  );
}
