'use client';

import HrPending from '@/components/hr/HrPending';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import type { EventMark } from './filingBatch.logic';
import type { InsuranceEvent, InsuranceStatus } from '@/lib/hr/insurance/types';

interface CreateBatchDialogProps {
  isOpen: boolean; onClose: () => void; onCreated: (batchId: string) => void;
  marks?: EventMark[]; events?: InsuranceEvent[]; statuses?: InsuranceStatus[];
}

export default function CreateBatchDialog(props: CreateBatchDialogProps) {
  const { t } = useLanguage();
  if (!props.isOpen) return null;
  return <ModalPortal><div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"><div className="bg-white dark:bg-neutral-900 p-6 rounded-xl"><HrPending title={t("신고 묶음 생성")} actions={["신고 묶음 생성"]} />
    <button type="button" onClick={props.onClose} className="min-h-[44px] border rounded">{t('닫기')}</button>
  </div></div></ModalPortal>;
}
