'use client';

import HrPending from '@/components/hr/HrPending';
import type { HrFilingProfile } from '@/lib/hr/insurance/filingColumns';
import type { UseFilingBatchesReturn } from '@/hooks/hr/useFilingBatches';

interface FilingSectionProps {
  profile: HrFilingProfile | null;
  batches: UseFilingBatchesReturn;
}

export default function FilingSection(props: FilingSectionProps) {
  return <div><HrPending title="신고 묶음" actions={["신고 파일 만들기"]} />
  </div>;
}
