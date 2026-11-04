'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { PreviewRow } from '@/lib/excel/inventoryImport';
import { AlertCircle, CheckCircle } from 'lucide-react';

interface ImportPreviewTableProps {
  rows: PreviewRow[];
}

export default function ImportPreviewTable({ rows }: ImportPreviewTableProps) {
  const { t } = useLanguage();

  if (rows.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
        {t('미리보기할 행 데이터가 없습니다.')}
      </div>
    );
  }

  return (
    <div className="max-h-64 overflow-y-auto border border-neutral-200 dark:border-neutral-700 rounded-lg">
      <div className="overflow-x-auto"><table className="w-full text-left text-xs md:text-sm">
        <thead
          className="sticky top-0 bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 font-semibold border-b border-neutral-200"
        >
          <tr>
            <th className="py-2 px-3 w-16 text-center">{t('행 번호')}</th>
            <th className="py-2 px-3">{t('자재명')}</th>
            <th className="py-2 px-3 w-24 text-center">{t('구분')}</th>
            <th className="py-2 px-3">{t('상태 / 오류')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
          {rows.map((r, idx) => {
            const hasError = r.errors.length > 0;
            const rowClass = hasError
              ? 'bg-red-50/60 dark:bg-red-950/20'
              : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40';
            return (
              <tr key={`${r.row}-${idx}`} className={rowClass}>
                <td className="py-2 px-3 text-center text-neutral-500 dark:text-neutral-400">
                  {r.row}
                </td>
                <td className="py-2 px-3 font-medium text-neutral-900 dark:text-neutral-100">
                  {r.item_name || <span className="text-red-500 italic">{t('품목명 없음')}</span>}
                </td>
                <td className="py-2 px-3 text-center">
                  {r.action === 'new' ? (
                    <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded bg-blue-100 text-blue-700">
                      {t('신규')}
                    </span>
                  ) : (
                    <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded bg-emerald-100 text-emerald-700">
                      {t('기존 합산')}
                    </span>
                  )}
                </td>
                <td className="py-2 px-3">
                  {hasError ? (
                    <div className="flex items-center gap-1.5 text-red-600 dark:text-red-400 font-medium">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{r.errors.join(', ')}</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle className="w-4 h-4 shrink-0" />
                      <span>{t('정상')}</span>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
    </div>
  );
}
