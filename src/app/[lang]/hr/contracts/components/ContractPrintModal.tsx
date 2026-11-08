'use client';

import type { EmploymentContract } from '@/hooks/hr/useEmploymentContracts';
import HrPending from '@/components/hr/HrPending';

export default function ContractPrintModal(_props: { contract: EmploymentContract; onClose: () => void }) {
  return <HrPending title="계약서 인쇄" actions={['인쇄']} />;
}
