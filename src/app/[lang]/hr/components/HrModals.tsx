import type { useHrDashboard } from '@/hooks/useHrDashboard';
import { HrLeaveFormModal } from '@/components/hr/HrLeaveFormModal';

interface HrModalsProps { hr: ReturnType<typeof useHrDashboard>; company_code: string; companyName: string }

export function HrModals({ hr }: HrModalsProps) {
  return <HrLeaveFormModal isOpen={hr.showLeaveForm} onClose={() => hr.setShowLeaveForm(false)}
    onSubmit={() => { void hr.loadAll(); }} />;
}
