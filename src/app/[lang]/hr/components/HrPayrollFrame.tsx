'use client';

import { useHrDashboard } from '@/hooks/useHrDashboard';
import { HrTabNavigation } from '@/components/hr/HrTabNavigation';
import HrPayrollList from '@/components/hr/HrPayrollList';

export function HrPayrollFrame({ hr }: { hr: ReturnType<typeof useHrDashboard>; visibleBranches: string[] }) {
  return <main className="p-6 space-y-4">
    <HrTabNavigation currentTab={hr.tab} onSwitchTab={hr.switchTab} />
    <HrPayrollList month={hr.payrollFilterMonth} setMonth={hr.setPayrollFilterMonth} />
  </main>;
}
