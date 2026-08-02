"use client";

import React from 'react';
import ShadowTrackerPage from '@/app/[lang]/production/shadow-tracker/page';

export default function ProductionShadowTrackerFrame() {
  return (
    <section 
      id="prod-shadow-tracker" 
      className="w-full h-[100dvh] shrink-0 overflow-hidden"
      style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
    >
      <div className="w-full h-full overflow-y-auto custom-scrollbar pt-4">
        <ShadowTrackerPage />
        <div className="h-[200px] shrink-0 w-full" />
      </div>
    </section>
  );
}
