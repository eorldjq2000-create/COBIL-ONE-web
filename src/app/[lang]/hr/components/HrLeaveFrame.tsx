import React from "react";
import { HrTabNavigation } from "@/components/hr/HrTabNavigation";
import { HrLeaveTab } from "@/components/hr/HrLeaveTab";
import { useHrDashboard } from "@/hooks/useHrDashboard";

interface HrLeaveFrameProps {
  hr: ReturnType<typeof useHrDashboard>;
  visibleBranches: string[];
}

export function HrLeaveFrame({ hr, visibleBranches }: HrLeaveFrameProps) {
  return (
    <section 
      id="hr-leave" 
      className="w-full h-[100dvh] shrink-0 overflow-hidden"
      style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
    >
      <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
        <HrTabNavigation currentTab={hr.tab} onSwitchTab={hr.switchTab} />
        <HrLeaveTab
          leaves={hr.leaves}
          leaveMonth={hr.leaveMonth}
          setLeaveMonth={hr.setLeaveMonth}
          branchFilter={hr.branchFilter}
          setBranchFilter={hr.setBranchFilter}
          uniqueBranches={hr.uniqueBranches}
          visibleBranches={visibleBranches}
          effectiveBranchFilter={hr.effectiveBranchFilter}
          expandedBranches={hr.expandedBranches}
          toggleBranch={hr.toggleBranch}
          isDirectorOrAbove={Boolean(hr.isDirectorOrAbove)}
          onRefresh={hr.loadAll}
        />
        <div className="h-[200px] shrink-0 w-full" />
      </main>
    </section>
  );
}
