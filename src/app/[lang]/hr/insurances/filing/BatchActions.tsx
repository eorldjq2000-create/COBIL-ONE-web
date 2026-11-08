'use client';

import HrPending from '@/components/hr/HrPending';
import type { FilingBatchDetail } from '@/hooks/hr/useFilingBatchEditor';

interface BatchActionsProps {
  batch: FilingBatchDetail;
  onReload: () => Promise<void> | void;
  onNavigateBatch?: (batchId: string) => void;
  placement?: 'banner' | 'buttons' | 'header';
  errorCount?: number;
  submitGuide?: string[] | string;
}

export default function BatchActions(props: BatchActionsProps) {
  return <div><HrPending title="신고 처리" actions={["파일 만들기","제출 완료","정정","폐기"]} />
  </div>;
}
