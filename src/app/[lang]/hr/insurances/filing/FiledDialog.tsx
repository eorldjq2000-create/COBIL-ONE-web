'use client';

import HrPending from '@/components/hr/HrPending';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';

interface FiledDialogProps {
  isOpen: boolean;
  onClose: () => void;
  batchId: string;
  onSuccess: () => Promise<void> | void;
}

export default function FiledDialog(props: FiledDialogProps) {
  const { t } = useLanguage();
  if (!props.isOpen) return null;
  return <ModalPortal><div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"><div className="bg-white dark:bg-neutral-900 p-6 rounded-xl"><HrPending title={t("신고 제출 결과")} actions={["저장"]} />
    <button type="button" onClick={props.onClose} className="min-h-[44px] border rounded">{t('닫기')}</button>
  </div></div></ModalPortal>;
}
