'use client';

import UnavailableFeature from '@/components/collaboration/UnavailableFeature';
import { useLanguage } from '@/contexts/LanguageContext';

export function ResignationMigrationCard() {
  const { t } = useLanguage();
  return <UnavailableFeature title={t("퇴직 승인과 계약 권한 이양")} />;
}
