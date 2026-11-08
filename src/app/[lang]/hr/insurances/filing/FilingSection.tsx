'use client';

import HrPending from '@/components/hr/HrPending';
import type { HrFilingProfile } from '@/lib/hr/insurance/filingColumns';
import type { UseFilingBatchesReturn } from '@/hooks/hr/useFilingBatches';
import { useLanguage } from '@/contexts/LanguageContext';

interface FilingSectionProps {
  profile: HrFilingProfile | null;
  batches: UseFilingBatchesReturn;
}

export default function FilingSection(props: FilingSectionProps) {
  const { t } = useLanguage();
  return <div><HrPending title={t("신고 묶음")} actions={["신고 파일 만들기"]} />
  </div>;
}
