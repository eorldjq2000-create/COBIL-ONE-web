'use client';

import React from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import type { CostVarianceResult } from '@/lib/costing/types';
import { formatKrw, formatVarianceKrw } from './costFormatters';

interface VarianceDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: CostVarianceResult | null;
}

export function VarianceDetailModal({ isOpen, onClose, order }: VarianceDetailModalProps) {
  const { t } = useLanguage();

  if (!isOpen || !order) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-xl rounded-xl bg-white p-6 shadow-2xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {t('원가 차이 세부 분석')}
              </h3>
              <p className="text-xs text-slate-500">
                {order.order_id} - {order.product_name} ({order.quantity}{t('개')})
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              aria-label={t('닫기')}
            >
              ✕
            </button>
          </div>

          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 text-center dark:bg-slate-800">
              <div>
                <p className="text-xs text-slate-500">{t('표준 총원가')}</p>
                <p className="text-sm font-semibold">{formatKrw(order.standard_total_cost)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t('실제 총원가')}</p>
                <p className="text-sm font-semibold">{formatKrw(order.actual_total_cost)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t('총 차이')}</p>
                <p className={`text-sm font-bold ${order.total_variance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {formatVarianceKrw(order.total_variance)}
                </p>
              </div>
            </div>

            <div className="rounded-lg border p-3 dark:border-slate-800">
              <h4 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('4대 원가 차이 분석')}
              </h4>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between border-b pb-1 dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-400">{t('재료 가격 차이')}</span>
                  <span className={order.material_price_variance > 0 ? 'text-rose-600' : 'text-slate-700'}>
                    {formatVarianceKrw(order.material_price_variance)}
                  </span>
                </div>
                <div className="flex justify-between border-b pb-1 dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-400">{t('재료 수량 차이')}</span>
                  <span className={order.material_qty_variance > 0 ? 'text-rose-600' : 'text-slate-700'}>
                    {formatVarianceKrw(order.material_qty_variance)}
                  </span>
                </div>
                <div className="flex justify-between border-b pb-1 dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-400">{t('노무 임률 차이')}</span>
                  <span className={order.labor_rate_variance > 0 ? 'text-rose-600' : 'text-slate-700'}>
                    {formatVarianceKrw(order.labor_rate_variance)}
                  </span>
                </div>
                <div className="flex justify-between border-b pb-1 dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-400">{t('노무 능률 차이')}</span>
                  <span className={order.labor_eff_variance > 0 ? 'text-rose-600' : 'text-slate-700'}>
                    {formatVarianceKrw(order.labor_eff_variance)}
                  </span>
                </div>
                <div className="flex justify-between pb-1">
                  <span className="text-slate-600 dark:text-slate-400">{t('제조간접비 차이')}</span>
                  <span className={order.overhead_variance > 0 ? 'text-rose-600' : 'text-slate-700'}>
                    {formatVarianceKrw(order.overhead_variance)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-indigo-50 p-3 dark:bg-indigo-950/40">
              <span className="text-xs font-medium text-indigo-900 dark:text-indigo-200">
                {t('최대 차이 주원인')}
              </span>
              <span className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-bold text-white">
                {order.primary_cause}
              </span>
            </div>
          </div>

          <div className="mt-6 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
            >
              {t('확인')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
