"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { ItemForecastResult } from '@/lib/forecast/types';

interface ForecastTableProps {
  items: ItemForecastResult[];
  selectedItem: ItemForecastResult | null;
  onSelectItem: (item: ItemForecastResult) => void;
  checkedIds: Set<string>;
  onToggleCheck: (itemId: string) => void;
  onToggleCheckAll: () => void;
}

export default function ForecastTable({
  items,
  selectedItem,
  onSelectItem,
  checkedIds,
  onToggleCheck,
  onToggleCheckAll,
}: ForecastTableProps) {
  const { t } = useLanguage();
  const numFmt = new Intl.NumberFormat('ko-KR');

  const eligibleItems = items.filter((it) => it.status === 'OK' && it.forecast.length > 0);
  const isAllChecked = eligibleItems.length > 0 && eligibleItems.every((it) => checkedIds.has(it.itemId));

  // Determine dynamic forecast month labels from the first available forecast
  const sampleForecast = items.find((it) => it.forecast.length > 0)?.forecast || [];
  const monthLabels = sampleForecast.map((f) => f.month);

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-neutral-800 dark:bg-neutral-800/60 dark:text-slate-300">
          <tr>
            <th className="w-10 px-3 py-3 text-center">
              <input
                type="checkbox"
                aria-label={t('전체 선택')}
                checked={isAllChecked}
                onChange={onToggleCheckAll}
                disabled={eligibleItems.length === 0}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </th>
            <th className="px-3 py-3 font-semibold">{t('품목')}</th>
            <th className="px-3 py-3 font-semibold">{t('예측 방법')}</th>
            <th className="px-3 py-3 font-semibold">{t('정확도(MAPE)')}</th>
            <th className="px-3 py-3 text-right font-semibold">{monthLabels[0] || t('1개월차')}</th>
            <th className="px-3 py-3 text-right font-semibold">{monthLabels[1] || t('2개월차')}</th>
            <th className="px-3 py-3 text-right font-semibold">{monthLabels[2] || t('3개월차')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-neutral-800">
          {items.length === 0 ? (
            <tr>
              <td colSpan={7} className="py-8 text-center text-slate-400">
                {t('조회된 수요예측 데이터가 없습니다.')}
              </td>
            </tr>
          ) : (
            items.map((item) => {
              const isSelected = selectedItem?.itemId === item.itemId;
              const isInsufficient = item.status === 'INSUFFICIENT_DATA';
              const isChecked = checkedIds.has(item.itemId);

              return (
                <tr
                  key={item.itemId}
                  onClick={() => onSelectItem(item)}
                  className={`cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-indigo-50/60 dark:bg-indigo-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-neutral-800/40'
                  } ${isInsufficient ? 'opacity-60 text-slate-400' : 'text-slate-700 dark:text-slate-200'}`}
                >
                  <td
                    className="px-3 py-2.5 text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      aria-label={item.itemName}
                      checked={isChecked}
                      disabled={isInsufficient}
                      onChange={() => onToggleCheck(item.itemId)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-40"
                    />
                  </td>
                  <td className="px-3 py-2.5 font-medium">
                    <div>{item.itemName}</div>
                    <div className="text-[11px] text-slate-400">{item.itemId}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    {isInsufficient ? (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-neutral-800">
                        {t('데이터 부족')}
                      </span>
                    ) : (
                      <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                        {item.methodName}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono">
                    {item.mape !== null ? `${item.mape}%` : '-'}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {item.forecast[0] ? numFmt.format(item.forecast[0].qty) : '-'}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {item.forecast[1] ? numFmt.format(item.forecast[1].qty) : '-'}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {item.forecast[2] ? numFmt.format(item.forecast[2].qty) : '-'}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
