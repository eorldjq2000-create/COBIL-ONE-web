'use client';

import { useHrDashboard } from '@/hooks/useHrDashboard';
import HrV2Overview from '@/components/hr/HrV2Overview';
import { HrTabNavigation } from '@/components/hr/HrTabNavigation';

export function HrDashboardFrame({ hr }: { hr: ReturnType<typeof useHrDashboard>; visibleBranches?: string[] }) {
  return <main className="p-6 space-y-4">
    <HrTabNavigation currentTab={hr.tab} onSwitchTab={hr.switchTab} />
    <HrV2Overview />
  </main>;
}
