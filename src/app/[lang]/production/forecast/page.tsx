import React from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import ForecastContainer from '@/components/production/forecast/ForecastContainer';

export default function ForecastPage() {
  return (
    <SubscriptionGuard moduleId="production">
      <div className="mx-auto max-w-7xl p-6">
        <ForecastContainer />
      </div>
    </SubscriptionGuard>
  );
}
