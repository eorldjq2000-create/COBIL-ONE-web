'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { EcoImpactSummary } from '@/lib/production/ecos/types';
import { AlertTriangle, Boxes, Clock, PackageCheck, ShoppingCart } from 'lucide-react';

interface EcoImpactTableProps {
  impact: EcoImpactSummary;
}

const numFmt = new Intl.NumberFormat('ko-KR');

export default function EcoImpactTable({ impact }: EcoImpactTableProps) {
  const { t } = useLanguage();
  const summary = impact.summary || {
    openOrderCount: impact.open_orders?.length || 0,
    totalStockQty: impact.stock_qty || 0,
    openPoCount: impact.open_pos?.length || 0,
    affectedParentCount: impact.affected_parents?.length || 0
  };

  return (
    <div className="space-y-4 text-xs font-jakarta">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-500/10">
          <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-semibold mb-1">
            <Clock className="w-3.5 h-3.5" />
            <span>{t('진행 생산지시')}</span>
          </div>
          <div className="text-lg font-bold font-mono text-amber-700 dark:text-amber-300">
            {numFmt.format(summary.openOrderCount)}{t('건')}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-500/10">
          <div className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-semibold mb-1">
            <Boxes className="w-3.5 h-3.5" />
            <span>{t('현재 재고')}</span>
          </div>
          <div className="text-lg font-bold font-mono text-blue-700 dark:text-blue-300">
            {numFmt.format(summary.totalStockQty)}{t('개')}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-purple-200 dark:border-purple-900/50 bg-purple-500/10">
          <div className="flex items-center gap-1.5 text-purple-600 dark:text-purple-400 font-semibold mb-1">
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>{t('미입고 발주')}</span>
          </div>
          <div className="text-lg font-bold font-mono text-purple-700 dark:text-purple-300">
            {numFmt.format(summary.openPoCount)}{t('건')}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-500/10">
          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold mb-1">
            <PackageCheck className="w-3.5 h-3.5" />
            <span>{t('상위 조립품')}</span>
          </div>
          <div className="text-lg font-bold font-mono text-emerald-700 dark:text-emerald-300">
            {numFmt.format(summary.affectedParentCount)}{t('종')}
          </div>
        </div>
      </div>

      {impact.open_orders && impact.open_orders.length > 0 && (
        <div className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-2">
          <div className="font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            <span>{t('영향 받는 진행 생산지시 목록')}</span>
          </div>
          <div className="max-h-36 overflow-y-auto space-y-1">
            {impact.open_orders.map((ord) => (
              <div key={ord.orderId} className="flex items-center justify-between p-2 rounded bg-neutral-50 dark:bg-neutral-800 text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-neutral-500">{ord.orderNo || ord.orderId}</span>
                  <span className="font-medium">{ord.product_name}</span>
                </div>
                <div className="flex items-center gap-3 font-mono">
                  <span>{t('수량')}: {numFmt.format(ord.quantity)}</span>
                  <span className="px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-[10px]">
                    {t('개정')}: {ord.bom_rev || t('미지정')}
                  </span>
                  <span className="text-neutral-400">{ord.status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {impact.open_pos && impact.open_pos.length > 0 && (
        <div className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-2">
          <div className="font-semibold text-neutral-700 dark:text-neutral-300">
            {t('미입고 발주(PO) 잔여 목록')}
          </div>
          <div className="max-h-28 overflow-y-auto space-y-1">
            {impact.open_pos.map((po) => (
              <div key={po.poId + po.itemId} className="flex items-center justify-between p-2 rounded bg-neutral-50 dark:bg-neutral-800 text-[11px]">
                <span className="font-mono">{po.poNo || po.poId}</span>
                <span className="text-neutral-600 dark:text-neutral-400">{po.itemId}</span>
                <span className="font-mono font-bold text-purple-600 dark:text-purple-400">
                  {t('잔여')}: {numFmt.format(po.remainingQty)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
