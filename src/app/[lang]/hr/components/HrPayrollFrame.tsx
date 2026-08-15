"use client";

import React from "react";
import { HrTabNavigation } from "@/components/hr/HrTabNavigation";
import { HrPayrollTab } from "@/components/hr/HrPayrollTab";
import { useHrDashboard } from "@/hooks/useHrDashboard";

interface HrPayrollFrameProps {
  hr: ReturnType<typeof useHrDashboard>;
  visibleBranches: string[];
}

export function HrPayrollFrame({ hr, visibleBranches }: HrPayrollFrameProps) {
  return (
    <section 
      id="hr-payroll" 
      className="w-full h-[100dvh] shrink-0 overflow-hidden"
      style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
    >
      <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
        <HrTabNavigation currentTab={hr.tab} onSwitchTab={hr.switchTab} />
        <HrPayrollTab
          payrolls={hr.payrolls}
          loading={hr.loading}
          payday={hr.payday}
          setPayday={hr.setPayday}
          payrollFilterMonth={hr.payrollFilterMonth}
          setPayrollFilterMonth={hr.setPayrollFilterMonth}
          branchFilter={hr.branchFilter}
          setBranchFilter={hr.setBranchFilter}
          uniqueBranches={hr.uniqueBranches}
          visibleBranches={visibleBranches}
          expandedBranches={hr.expandedBranches}
          toggleBranch={hr.toggleBranch}
          canViewAllPayroll={Boolean(hr.canViewAllPayroll)}
          isDirectorOrAbove={Boolean(hr.isDirectorOrAbove)}
          allStaff={hr.allStaff}
          payrollSettings={hr.payrollSettings}
          onSubmitPayroll={hr.handlePayroll}
          onSelectPayroll={(p) => {
            hr.setSelectedPayroll(p);
            hr.setShowPayStubViewer(true);
          }}
          onTogglePaid={(id, status) => hr.handleTogglePaid(id, status)}
          onSavePayday={(val) => hr.handleSavePayday(val)}
        />
        <div className="h-[200px] shrink-0 w-full" />
      </main>
    </section>
  );
}
