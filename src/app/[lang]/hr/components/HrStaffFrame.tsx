"use client";

import React from "react";
import { HrTabNavigation } from "@/components/hr/HrTabNavigation";
import StaffManagement from "@/components/StaffManagement";
import { useHrDashboard } from "@/hooks/useHrDashboard";

interface HrStaffFrameProps {
  hr: ReturnType<typeof useHrDashboard>;
}

export function HrStaffFrame({ hr }: HrStaffFrameProps) {
  return (
    <section 
      id="hr-staff" 
      className="w-full h-[100dvh] shrink-0 overflow-hidden"
      style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
    >
      <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
        <HrTabNavigation currentTab={hr.tab} onSwitchTab={hr.switchTab} />
        <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-2 shadow-sm">
          <StaffManagement />
        </div>
        <div className="h-[200px] shrink-0 w-full" />
      </main>
    </section>
  );
}
