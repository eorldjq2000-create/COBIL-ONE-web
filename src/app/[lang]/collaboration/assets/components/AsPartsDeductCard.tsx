'use client';

import UnavailableFeature from '@/components/collaboration/UnavailableFeature';
import { useLanguage } from '@/contexts/LanguageContext';

export function AsPartsDeductCard() {
  const { t } = useLanguage();
  return <UnavailableFeature title={t("AS 수리 부품 차감")} />;
}
