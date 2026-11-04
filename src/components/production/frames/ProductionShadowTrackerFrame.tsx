import React from 'react';
import ShadowTrackerPage from '@/app/[lang]/production/shadow-tracker/page';

export default function ProductionShadowTrackerFrame() {
  return (
    <section 
      id="prod-shadow-tracker" 
      className="w-full shrink-0"
    >
      <div className="w-full pt-4">
        <ShadowTrackerPage />
      </div>
    </section>
  );
}
