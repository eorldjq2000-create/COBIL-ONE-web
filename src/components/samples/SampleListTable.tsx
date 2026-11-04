'use client';

import React from 'react';
import { Eye, AlertTriangle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { SampleRequest } from '@/lib/sales/samples/types';
import { isSampleOverdue } from '@/lib/sales/samples/deadline';
import SampleStatusBadge from './SampleStatusBadge';

interface SampleListTableProps {
  samples: SampleRequest[];
  onSelectSample: (sample: SampleRequest) => void;
  isLoading?: boolean;
}

export default function SampleListTable({ samples, onSelectSample, isLoading }: SampleListTableProps) {
  const { t } = useLanguage();
  const formatNum = (n: number) => new Intl.NumberFormat('ko-KR').format(n);

  if (isLoading) {
    return (
      <div className="p-8 text-center text-xs text-neutral-400">
        {t('진행 중')}
      </div>
    );
  }

  if (!samples || samples.length === 0) {
    return (
      <div className="p-12 text-center text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl">
        {t('등록된 품목이 없습니다.')}
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-neutral-50 dark:bg-neutral-800/60 text-neutral-600 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="py-3 px-4 font-semibold">{t('번호')}</th>
              <th className="py-3 px-4 font-semibold">{t('고객사명')}</th>
              <th className="py-3 px-4 font-semibold">{t('영업 기회')}</th>
              <th className="py-3 px-4 font-semibold">{t('품목')}</th>
              <th className="py-3 px-4 font-semibold">{t('마감일')}</th>
              <th className="py-3 px-4 font-semibold text-center">{t('상태')}</th>
              <th className="py-3 px-4 font-semibold text-right">{t('상세보기')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {samples.map((s) => {
              const overdue = s.status === 'SHIPPED' && s.due_date && isSampleOverdue(s.due_date);
              const itemsText = s.items?.length
                ? `${s.items[0].item_name} × ${formatNum(s.items[0].qty)}${s.items.length > 1 ? ` ${t('외')} ${s.items.length - 1}${t('건')}` : ''}`
                : '-';

              return (
                <tr
                  key={s.id}
                  onClick={() => onSelectSample(s)}
                  className="hover:bg-neutral-50/80 dark:hover:bg-neutral-800/40 cursor-pointer transition-colors"
                >
                  <td className="py-3 px-4 font-medium text-blue-600 dark:text-blue-400">
                    {s.sample_no}
                  </td>
                  <td className="py-3 px-4 font-medium text-neutral-900 dark:text-neutral-100">
                    {s.client_name}
                  </td>
                  <td className="py-3 px-4 text-neutral-600 dark:text-neutral-400">
                    {s.opportunity_name || '-'}
                  </td>
                  <td className="py-3 px-4 text-neutral-700 dark:text-neutral-300">
                    {itemsText}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1.5">
                      <span className={overdue ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-neutral-500'}>
                        {s.due_date || '-'}
                      </span>
                      {overdue && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                          <AlertTriangle className="w-3 h-3" />
                          {t('초과')}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-center">
                    <SampleStatusBadge status={s.status} result={s.result} />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectSample(s);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-neutral-600 dark:text-neutral-300 hover:text-blue-600 dark:hover:text-blue-400 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 rounded-lg transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {t('상세보기')}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
