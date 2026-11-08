'use client';

import { useHrDashboard } from '@/hooks/useHrDashboard';
import HrV2Attendance from '@/components/hr/HrV2Attendance';
import { HrTabNavigation } from '@/components/hr/HrTabNavigation';

export function HrAttendanceFrame({ hr }: { hr: ReturnType<typeof useHrDashboard>; visibleBranches?: string[] }) {
  return <main className="p-6 space-y-4">
    <HrTabNavigation currentTab={hr.tab} onSwitchTab={hr.switchTab} />
    <HrV2Attendance onCheckIn={hr.handleCheckIn} />
  </main>;
}
