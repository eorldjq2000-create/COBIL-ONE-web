'use client';

import HrPending from '@/components/hr/HrPending';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import type { FilingBatchDetail } from '@/hooks/hr/useFilingBatchEditor';

interface RrnEntryDialogProps {
  isOpen: boolean; onClose: () => void; batch: FilingBatchDetail;
  onSuccess?: () => Promise<void> | void; submitGuide?: string[] | string;
}

export default function RrnEntryDialog(props: RrnEntryDialogProps) {
  const { t } = useLanguage();
  if (!props.isOpen) return null;
  return <ModalPortal><div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"><div className="bg-white dark:bg-neutral-900 p-6 rounded-xl"><HrPending title={t("주민등록번호 입력·신고 파일")} actions={["파일 만들기"]} />
    <button type="button" onClick={props.onClose} className="min-h-[44px] border rounded">{t('닫기')}</button>
  </div></div></ModalPortal>;
}
