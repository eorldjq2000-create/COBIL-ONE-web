'use client';

import HrPending from '@/components/hr/HrPending';
import { useLanguage } from '@/contexts/LanguageContext';

export function JobCreationModal({ onClose }: { onClose: () => void; onCreate: (event: React.FormEvent) => void }) {
  const { t } = useLanguage();
  return <div><HrPending title={t("급여 밴드·채용 양식")} actions={['검증 후 발행']} />
    <button type="button" onClick={onClose}>{t('닫기')}</button></div>;
}
