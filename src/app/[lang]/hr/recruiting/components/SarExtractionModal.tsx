'use client';

import type { Candidate } from '@/hooks/useRecruitingAts';
import HrPending from '@/components/hr/HrPending';
import { useLanguage } from '@/contexts/LanguageContext';

export function SarExtractionModal({ onClose }: { candidate: Candidate; onClose: () => void; onExtract: (candidate: Candidate) => void }) {
  const { t } = useLanguage();
  return <div><HrPending title={t("정보주체 열람 패키지")} actions={['패키지 추출']} />
    <button type="button" onClick={onClose}>{t('닫기')}</button></div>;
}
