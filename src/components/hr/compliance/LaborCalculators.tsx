'use client';

import HrPending from '../HrPending';
import { useLanguage } from '@/contexts/LanguageContext';

export default function LaborCalculators() {
  const { t } = useLanguage();
  return <HrPending title={t("노무 계산")} actions={['주 52시간 판정', '퇴직금 계산', '연차수당 계산']} />;
}
