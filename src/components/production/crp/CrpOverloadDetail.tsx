"use client";

import React from 'react';
import Link from 'next/link';
import { AlertCircle, Calendar, ExternalLink, ArrowRight } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { CrpHeatmapCell } from '@/lib/production/crp/types';

interface CrpOverloadDetailProps {
  cell: CrpHeatmapCell | null;
}

export default function CrpOverloadDetail({ cell }: CrpOverloadDetailProps) {
  const { t } = useLanguage();
  const numFmt = new Intl.NumberFormat('ko-KR');

  if (!cell) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-300 p-6 text-slate-400 dark:border-neutral-700">
        <p className="text-xs">{t('히트맵 셀을 클릭하면 원인 생산지시 목록과 해결 대안이 표시됩니다.')}</p>
      </div>
    );
  }

  const isOverloaded = cell.status === 'OVERLOAD';

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          {isOverloaded && (
            <AlertCircle className="h-5 w-5 text-rose-500" />
          )}
          <div>
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {cell.bucket_label} {cell.workcenter} ({cell.start_date} ~ {cell.end_date})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('총 부하')}: <span className="font-mono font-medium text-slate-700 dark:text-slate-200">{numFmt.format(cell.load_min)}분</span> /{' '}
              {t('가용 능력')}: <span className="font-mono font-medium text-slate-700 dark:text-slate-200">{numFmt.format(cell.capacity_min)}분</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`rounded-md px-3 py-1 font-mono text-xs font-bold ${
              isOverloaded
                ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
            }`}
          >
            {t('가동률')}: {cell.util}%
          </span>
        </div>
      </div>

      <div>
        <h4 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
          {t('부하 유발 생산지시 및 계획 목록')} ({cell.contributing_orders.length}건)
        </h4>

        {cell.contributing_orders.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">
            {t('해당 기간에 할당된 생산지시가 없습니다.')}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-100 dark:border-neutral-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 dark:bg-neutral-800/50 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2 font-medium">{t('지시/계획 번호')}</th>
                  <th className="px-3 py-2 font-medium">{t('품목명')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('계획 수량')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('소요 시간')}</th>
                  <th className="px-3 py-2 text-center font-medium">{t('대안 조치')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-neutral-800">
                {cell.contributing_orders.map((ord, idx) => (
                  <tr key={`${ord.order_id}-${idx}`} className="hover:bg-slate-50/50 dark:hover:bg-neutral-800/30">
                    <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">
                      {ord.order_id}
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">
                      {ord.item_name}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {numFmt.format(ord.qty)}개
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-medium text-indigo-600 dark:text-indigo-400">
                      {numFmt.format(ord.load_min)}분
                    </td>
                    <td className="px-3 py-2 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <Link
                          href="/production/mps"
                          className="flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200 dark:bg-neutral-800 dark:text-slate-300"
                        >
                          <Calendar className="h-3 w-3" />
                          {t('일정 이동')}
                        </Link>
                        <Link
                          href="/production/subcontract"
                          className="flex items-center gap-1 rounded bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-700 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300"
                        >
                          <ExternalLink className="h-3 w-3" />
                          {t('외주로')}
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isOverloaded && (
        <div className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
          <div className="flex items-center gap-1 font-semibold">
            <ArrowRight className="h-3.5 w-3.5" />
            {t('과부하 해소 권고')}:
          </div>
          <p className="mt-1 text-[11px]">
            {t('해당 구간 부하가 100%를 초과했습니다. 생산 일정을 다른 주차로 분산하거나 외주 임가공 발주를 진행하세요.')}
          </p>
        </div>
      )}
    </div>
  );
}
