"use client";

import React from "react";
import { HrHeader } from "@/components/hr/HrHeader";
import { HrKpiCards } from "@/components/hr/HrKpiCards";
import { HrAttendanceBanner } from "@/components/hr/HrAttendanceBanner";
import { HrTabNavigation } from "@/components/hr/HrTabNavigation";
import { HrDashboardTab } from "@/components/hr/HrDashboardTab";
import { useHrDashboard } from "@/hooks/useHrDashboard";

interface HrDashboardFrameProps {
  hr: ReturnType<typeof useHrDashboard>;
}

export function HrDashboardFrame({ hr }: HrDashboardFrameProps) {
  const { todayKST, todayAttendance, isCheckedIn } = hr;

  return (
    <section 
      id="hr-dashboard" 
      className="w-full h-[100dvh] shrink-0 overflow-hidden"
      style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
    >
      <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
        <HrHeader
          tab={hr.tab}
          isCheckedIn={isCheckedIn}
          canViewAllPayroll={Boolean(hr.canViewAllPayroll)}
          onCheckIn={hr.handleCheckIn}
          onOpenPayrollSettings={() => hr.setShowPayrollSettings(true)}
          onOpenPayrollForm={() => hr.setShowPayrollForm(true)}
          onOpenLeaveForm={() => hr.setShowLeaveForm(true)}
        />
        <HrKpiCards
          allStaff={hr.allStaff}
          attendances={hr.attendances}
          leaves={hr.leaves}
          payday={hr.payday}
          todayKST={todayKST}
        />
        <HrAttendanceBanner todayAttendance={todayAttendance} isCheckedIn={isCheckedIn} />
        <HrTabNavigation currentTab={hr.tab} onSwitchTab={hr.switchTab} />
        <HrDashboardTab
          allStaff={hr.allStaff}
          attendances={hr.attendances}
          leaves={hr.leaves}
          payrolls={hr.payrolls}
          todayKST={todayKST}
          onSwitchTab={hr.switchTab}
          payrollFilterMonth={hr.payrollFilterMonth}
          setPayrollFilterMonth={hr.setPayrollFilterMonth}
          hrSnapshot={hr.hrSnapshot}
          isSnapshotLoading={hr.isSnapshotLoading}
          loading={hr.loading}
        />
        <div className="h-[200px] shrink-0 w-full" />
      </main>
    </section>
  );
}
