import React, { Suspense } from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { RentalClientPage } from './RentalClientPage';

export default function RentalPage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">...</div>}>
        <RentalClientPage />
      </Suspense>
    </SubscriptionGuard>
  );
}
