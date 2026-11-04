"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { SerialItem } from './types';
import { SerialStatusBadge } from './SerialStatusBadge';

interface SerialTableProps {
  serials: SerialItem[];
  loading: boolean;
  onSelectSerial: (serial: SerialItem) => void;
}

export function SerialTable({ serials, loading, onSelectSerial }: SerialTableProps) {
  const { t } = useLanguage();

  if (loading) {
    return (
      <div className="text-center py-12 text-slate-400 font-medium">
        {t('시리얼 대장을 로딩 중입니다...')}
      </div>
    );
  }

  if (serials.length === 0) {
    return (
      <div className="text-center py-12 text-slate-400 font-medium">
        {t('일치하는 시리얼 데이터가 없습니다.')}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-slate-600 dark:text-slate-300">
        <thead>
          <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-slate-400 font-semibold text-xs">
            <th className="px-6 py-3.5">{t('시리얼 번호')}</th>
            <th className="px-6 py-3.5">{t('품목')}</th>
            <th className="px-6 py-3.5">{t('상태')}</th>
            <th className="px-6 py-3.5">{t('위치')}</th>
            <th className="px-6 py-3.5">{t('출하')}</th>
            <th className="px-6 py-3.5">{t('보증 만료일')}</th>
            <th className="px-6 py-3.5 text-right">{t('상세')}</th>
          </tr>
        </thead>
        <tbody>
          {serials.map((s) => (
            <tr
              key={s.id || `${s.item_id}__${s.serial}`}
              className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors"
            >
              <td className="px-6 py-3.5 font-mono font-bold text-slate-800 dark:text-slate-100">
                {s.serial || s.serial_number}
              </td>
              <td className="px-6 py-3.5 font-medium text-slate-700 dark:text-slate-200">
                {s.item_name || s.item_id}
              </td>
              <td className="px-6 py-3.5">
                <SerialStatusBadge status={s.status} />
              </td>
              <td className="px-6 py-3.5 text-slate-600 dark:text-slate-300">
                {s.warehouse_id || s.list_id || '-'}
              </td>
              <td className="px-6 py-3.5 text-slate-600 dark:text-slate-300">
                {s.client_name || '-'}
              </td>
              <td className="px-6 py-3.5 font-mono text-xs text-slate-500">
                {s.warranty_until || '-'}
              </td>
              <td className="px-6 py-3.5 text-right">
                <button
                  type="button"
                  onClick={() => onSelectSerial(s)}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white dark:bg-indigo-950/40 dark:text-indigo-300 transition-colors"
                >
                  {t('상세')}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
