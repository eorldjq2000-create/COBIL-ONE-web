"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Search, Building, AlertCircle } from 'lucide-react';
import type { LedgerSummaryItem } from '@/services/finance/ledgerQuery';

interface LedgerSummaryTableProps {
  summaries: LedgerSummaryItem[];
  selectedClientId: string | null;
  loading: boolean;
  onSelectClient: (clientId: string) => void;
}

export function LedgerSummaryTable({
  summaries,
  selectedClientId,
  loading,
  onSelectClient,
}: LedgerSummaryTableProps) {
  const { t, formatCurrency } = useLanguage();
  const [searchTerm, setSearchTerm] = useState('');

  const filtered = summaries.filter(s =>
    s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.client_id.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h3 className="font-extrabold text-base text-neutral-900 dark:text-white flex items-center gap-2">
          <Building className="w-5 h-5 text-blue-500" />
          {t('거래처별 잔액 요약')}
        </h3>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder={t('거래처 검색...')}
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border dark:bg-neutral-800 dark:border-neutral-700"
          />
        </div>
      </div>

      {loading ? (
        <div className="space-y-2 py-4">
          <div className="h-10 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
          <div className="h-10 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
        </div>
      ) : filtered.length === 0 ? (
        <div
          className={`p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl
            border border-dashed border-neutral-300 dark:border-neutral-800 space-y-2`}
        >
          <AlertCircle className="w-8 h-8 text-neutral-400 mx-auto" />
          <p className="text-xs font-bold text-neutral-500">{t('거래처 요약 내역이 없습니다.')}</p>
        </div>
      ) : (
        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800">
              <tr className="text-neutral-400 font-extrabold uppercase">
                <th className="py-2.5 px-3">{t('거래처')}</th>
                <th className="py-2.5 px-3 text-right">{t('원장 잔액')}</th>
                <th className="py-2.5 px-3 text-right">{t('미결 금액')}</th>
                <th className="py-2.5 px-3 text-right">{t('미반제 크레딧')}</th>
                <th className="py-2.5 px-3 text-center">{t('최근 거래일')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
              {filtered.map(item => {
                const isSelected = item.client_id === selectedClientId;
                return (
                  <tr
                    key={item.client_id}
                    onClick={() => onSelectClient(item.client_id)}
                    className={`cursor-pointer transition hover:bg-neutral-50 dark:hover:bg-neutral-800/60 ${
                      isSelected ? 'bg-blue-50/80 dark:bg-blue-950/40 border-l-4 border-blue-600' : ''
                    }`}
                  >
                    <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white font-sans">
                      {item.name}
                    </td>
                    <td className="py-3 px-3 text-right font-black text-neutral-900 dark:text-white">
                      {formatCurrency(item.balance)}
                    </td>
                    <td className="py-3 px-3 text-right text-rose-600 font-bold">
                      {formatCurrency(item.openAmount)}
                    </td>
                    <td className="py-3 px-3 text-right text-emerald-600 font-bold">
                      {formatCurrency(item.unappliedCredit)}
                    </td>
                    <td className="py-3 px-3 text-center text-neutral-500 font-sans text-[11px]">
                      {item.lastActivityAt || '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
