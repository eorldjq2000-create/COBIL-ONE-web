'use client';

import HrPending from '@/components/hr/HrPending';
import type { FilingBatchDetail } from '@/hooks/hr/useFilingBatchEditor';
import { useLanguage } from '@/contexts/LanguageContext';

interface BatchActionsProps {
  batch: FilingBatchDetail;
  onReload: () => Promise<void> | void;
  onNavigateBatch?: (batchId: string) => void;
  placement?: 'banner' | 'buttons' | 'header';
  errorCount?: number;
  submitGuide?: string[] | string;
}

export default function BatchActions(props: BatchActionsProps) {
  const { t } = useLanguage();
  return <div><HrPending title={t("신고 처리")} actions={["파일 만들기","제출 완료","정정","폐기"]} />
  </div>;
}
