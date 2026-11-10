import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { getShipmentStatus } from '@/lib/logistics/shipmentStatus';
import { ledgerTrackingView } from '@/lib/logistics/waybill/waybill';

const BADGE_BASE = 'px-2.5 py-1 text-xs font-semibold rounded-full border';

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  READY: { label: '출하준비', cls: 'bg-indigo-50 text-indigo-600 border-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-400' },
  PLANNED: { label: '출하계획', cls: 'bg-indigo-50 text-indigo-600 border-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-400' },
  INSTRUCTED: { label: '지시완료', cls: 'bg-blue-50 text-blue-600 border-blue-100 dark:bg-blue-500/10 dark:text-blue-400' },
  PICKED: { label: '피킹완료', cls: 'bg-amber-50 text-amber-600 border-amber-100 dark:bg-amber-500/10 dark:text-amber-400' },
  PARTIAL_SHIPPED: { label: '부분출하', cls: 'bg-amber-50 text-amber-600 border-amber-100 dark:bg-amber-500/10 dark:text-amber-400' },
  SHIPPED: { label: '출하완료', cls: 'bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400' },
  DELIVERED: { label: '배송완료', cls: 'bg-teal-50 text-teal-600 border-teal-100 dark:bg-teal-500/10 dark:text-teal-400' },
  CANCELED: { label: '취소', cls: 'bg-neutral-100 text-neutral-500 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-400' },
};
STATUS_BADGE.CANCELLED = STATUS_BADGE.CANCELED;

const TRACKING_TONE_CLS: Record<string, string> = {
  neutral: 'bg-neutral-50 text-neutral-600 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-400',
  info: 'bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-500/10 dark:text-blue-400',
  warning: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400',
  error: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400',
};

export function ShipmentStatusBadge({ shipment }: { shipment: any }) {
  const { t } = useLanguage();
  const status = getShipmentStatus(shipment);
  const badge = STATUS_BADGE[status];
  const returnStatus = shipment?.return_status;
  const tracking = ledgerTrackingView(shipment);

  // 리터럴 t() 로 둬야 i18n 추출·동적 호출 래칫에 걸리지 않는다
  const labels: Record<string, string> = {
    READY: t('출하준비'), PLANNED: t('출하계획'), INSTRUCTED: t('지시완료'),
    PICKED: t('피킹완료'), PARTIAL_SHIPPED: t('부분출하'), SHIPPED: t('출하완료'),
    DELIVERED: t('배송완료'), CANCELED: t('취소'), CANCELLED: t('취소'),
  };

  const trackingLabels: Record<string, string> = {
    '미등록': t('미등록'),
    '접수/등록': t('운송장 등록'),
    '운송장 등록': t('운송장 등록'),
    '이동중': t('배송 중'),
    '배송 중': t('배송 중'),
    '배송출발': t('배송 출발'),
    '배송 출발': t('배송 출발'),
    '배송완료': t('배송완료'),
    '배송완료 확인': t('조회 배송완료'),
    '조회 배송완료': t('조회 배송완료'),
    '조회미확인': t('조회미확인'),
  };

  const trackingText = trackingLabels[tracking.label] ?? tracking.label;
  const toneCls = TRACKING_TONE_CLS[tracking.tone] ?? TRACKING_TONE_CLS.neutral;
  const trackingHint = tracking.suggestDeliver
    ? t('택배사 배송완료 확인 — 배송 완료 처리하세요')
    : (tracking.hint || trackingText);

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <span className={`${BADGE_BASE} ${badge ? badge.cls : STATUS_BADGE.CANCELED.cls}`}>
        {labels[status] ?? status}
      </span>
      <span
        title={trackingHint}
        className={`px-2 py-0.5 text-[10px] font-semibold rounded-full border cursor-help ${toneCls}`}
      >
        {trackingText}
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
