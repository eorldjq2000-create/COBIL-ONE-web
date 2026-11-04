'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { WithholdingRow, WithholdingSummary } from '@/lib/hr/withholding/types';
import { formatWon, formatNumber } from './formatters';

interface WithholdingTableProps {
  summary: WithholdingSummary | null;
  loading: boolean;
  onSelectRow: (row: WithholdingRow) => void;
}

export default function WithholdingTable({ summary, loading, onSelectRow }: WithholdingTableProps) {
  const { t } = useLanguage();

  if (loading) {
    return (
      <div className="bg-white rounded-lg border border-slate-200 p-8 text-center text-xs text-slate-400">
        {t('원천세 집계 데이터를 불러오는 중...')}
      </div>
    );
  }

  if (!summary) return null;

  return (
    <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs text-slate-600">
          <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200 uppercase">
            <tr>
              <th className="px-4 py-3 w-20">{t('코드')}</th>
              <th className="px-4 py-3">{t('소득 구분')}</th>
              <th className="px-4 py-3 text-right">{t('인원')}</th>
              <th className="px-4 py-3 text-right">{t('총지급액')}</th>
              <th className="px-4 py-3 text-right">{t('소득세')}</th>
              <th className="px-4 py-3 text-right">{t('지방소득세')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {summary.rows.map((row) => (
              <tr
                key={row.code}
                onClick={() => onSelectRow(row)}
                className="hover:bg-blue-50/50 cursor-pointer transition-colors"
              >
                <td className="px-4 py-3 font-mono font-bold text-blue-700">{row.code}</td>
                <td className="px-4 py-3 font-medium text-slate-900">
                  {t(row.name)}
                  {row.details && row.details.length > 0 && (
                    <span className="ml-2 text-[10px] text-slate-400">🔍 {t('상세보기')}</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right font-medium text-slate-800">
                  {formatNumber(row.people)} {t('명')}
                </td>
                <td className="px-4 py-3 text-right font-mono text-slate-900 font-semibold">
                  {formatWon(row.total_paid)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-slate-700">
                  {formatWon(row.income_tax)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-slate-700">
                  {formatWon(row.local_tax)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-slate-100/80 border-t-2 border-slate-300 font-bold text-slate-900">
            <tr>
              <td className="px-4 py-3 font-mono">{summary.total.code}</td>
              <td className="px-4 py-3">{t('합계')}</td>
              <td className="px-4 py-3 text-right">
                {formatNumber(summary.total.people)} {t('명')}
              </td>
              <td className="px-4 py-3 text-right font-mono text-blue-900">
                {formatWon(summary.total.total_paid)}
              </td>
              <td className="px-4 py-3 text-right font-mono">
                {formatWon(summary.total.income_tax)}
              </td>
              <td className="px-4 py-3 text-right font-mono">
                {formatWon(summary.total.local_tax)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
