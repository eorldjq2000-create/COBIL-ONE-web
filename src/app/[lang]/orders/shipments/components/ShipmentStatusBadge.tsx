import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { getShipmentStatus } from '@/lib/logistics/shipmentStatus';

const BADGE_BASE = 'px-2.5 py-1 text-xs font-semibold rounded-full border';

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  READY: { label: '출하준비', cls: 'bg-indigo-50 text-indigo-600 border-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-400' },
  PARTIAL_SHIPPED: { label: '부분출하', cls: 'bg-amber-50 text-amber-600 border-amber-100 dark:bg-amber-500/10 dark:text-amber-400' },
  SHIPPED: { label: '출하완료', cls: 'bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400' },
  DELIVERED: { label: '배송완료', cls: 'bg-teal-50 text-teal-600 border-teal-100 dark:bg-teal-500/10 dark:text-teal-400' },
  CANCELED: { label: '취소', cls: 'bg-neutral-100 text-neutral-500 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-400' },
};
STATUS_BADGE.CANCELLED = STATUS_BADGE.CANCELED;

export function ShipmentStatusBadge({ shipment }: { shipment: any }) {
  const { t } = useLanguage();
  const status = getShipmentStatus(shipment);
  const badge = STATUS_BADGE[status];
  const returnStatus = shipment?.return_status;
  // 리터럴 t() 로 둬야 i18n 추출·동적 호출 래칫에 걸리지 않는다
  const labels: Record<string, string> = {
    READY: t('출하준비'), PARTIAL_SHIPPED: t('부분출하'), SHIPPED: t('출하완료'),
    DELIVERED: t('배송완료'), CANCELED: t('취소'), CANCELLED: t('취소'),
  };

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <span className={`${BADGE_BASE} ${badge ? badge.cls : STATUS_BADGE.CANCELED.cls}`}>
        {labels[status] ?? status}
      </span>
      {returnStatus === 'PARTIAL' && (
        <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-rose-50 text-rose-600 border border-rose-200">
          {t('부분반품')}
        </span>
      )}
      {returnStatus === 'FULL' && (
        <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-rose-100 text-rose-700 border border-rose-300">
          {t('전량반품')}
        </span>
      )}
    </div>
  );
}
