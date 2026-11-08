'use client';

import UnavailableFeature from '@/components/collaboration/UnavailableFeature';
import { useLanguage } from '@/contexts/LanguageContext';

export function VehicleLimitCard() {
  const { t } = useLanguage();
  return <UnavailableFeature title={t("법인차량 비용 한도 검증")} />;
}
