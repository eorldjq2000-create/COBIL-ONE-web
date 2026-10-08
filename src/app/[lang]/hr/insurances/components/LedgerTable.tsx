'use client';

import React, { useMemo } from 'react';
import { Calendar, RefreshCw, AlertCircle, Play } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { InsurancePremiumLedgerRow } from '@/lib/hr/insurance/types';
import {
  computeLedgerSummary,
  getLedgerMismatchBadges,
  validateLedgerMonth,
} from './insuranceView.logic';

interface LedgerTableProps {
  ledger: InsurancePremiumLedgerRow[];
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  onGenerate: (month: string) => Promise<void>;
  onRefresh: (month: string) => Promise<void>;
  loading: boolean;
  error: string | null;
}

export default function LedgerTable({
  ledger,
  selectedMonth,
  onChangeMonth,
  onGenerate,
  onRefresh,
  loading,
  error,
}: LedgerTableProps) {
  const { t, formatCurrency } = useLanguage();

  const summary = useMemo(() => computeLedgerSummary(ledger), [ledger]);
  const monthValidation = useMemo(() => validateLedgerMonth(selectedMonth), [selectedMonth]);

  const handleGenerateClick = () => {
    if (!monthValidation.isValid) return;
    onGenerate(selectedMonth);
  };

  const handleRefreshClick = () => {
    if (!monthValidation.isValid) return;
    onRefresh(selectedMonth);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 rounded-xl">
            <Calendar className="w-4 h-4 text-neutral-400" />
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => onChangeMonth(e.target.value)}
              className="text-xs bg-transparent outline-none font-bold text-neutral-800 dark:text-neutral-200"
            />
          </div>

          <button
            type="button"
            onClick={handleGenerateClick}
            disabled={loading || !monthValidation.isValid}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{t('장부 생성 및 집계')}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleRefreshClick}
          disabled={loading || !monthValidation.isValid}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t('새로고침')}</span>
        </button>
      </div>

      {error && (
        <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-red-500 font-bold">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-1">
          <span className="text-neutral-400">{t('집계 인원')}</span>
          <div className="text-lg font-bold text-neutral-800 dark:text-neutral-200">
            {summary.totalCount} {t('명')}
          </div>
        </div>
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-1">
          <span className="text-neutral-400">{t('불일치 건수')}</span>
          <div className={`text-lg font-bold ${summary.mismatchCount > 0 ? 'text-red-500 flex items-center gap-1' : 'text-emerald-500'}`}>
            {summary.mismatchCount > 0 && <AlertCircle className="w-4 h-4" />}
            <span>{summary.mismatchCount} {t('건')}</span>
          </div>
        </div>
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-1">
          <span className="text-neutral-400">{t('근로자 공제 합계')}</span>
          <div className="text-base font-bold text-neutral-800 dark:text-neutral-200">
            {formatCurrency(summary.totalWorker)}
          </div>
        </div>
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-1">
          <span className="text-neutral-400">{t('사업주 부담 합계')}</span>
          <div className="text-base font-bold text-neutral-800 dark:text-neutral-200">
            {formatCurrency(summary.totalEmployer)}
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-neutral-50 dark:bg-neutral-950 text-neutral-400 font-bold border-b border-neutral-100 dark:border-neutral-800">
              <tr>
                <th className="p-3.5">{t('직원 ID')}</th>
                <th className="p-3.5 text-right">{t('기준 보수총액')}</th>
                <th className="p-3.5 text-right">{t('근로자 국민')}</th>
                <th className="p-3.5 text-right">{t('근로자 건강')}</th>
                <th className="p-3.5 text-right">{t('근로자 요양')}</th>
                <th className="p-3.5 text-right">{t('근로자 고용')}</th>
                <th className="p-3.5 text-right">{t('사업주 합계')}</th>
                <th className="p-3.5 text-center">{t('상태 / 불일치')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {ledger.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-neutral-400">
                    {loading
                      ? t('장부 데이터를 불러오는 중입니다...')
                      : t('해당 월의 보험료 장부 내역이 없습니다. [장부 생성 및 집계] 버튼을 눌러주세요.')}
                  </td>
                </tr>
              ) : (
                ledger.map((row) => {
                  const badges = getLedgerMismatchBadges(row);
                  const employerTotal =
                    (row.employer?.pension || 0) +
                    (row.employer?.health || 0) +
                    (row.employer?.ltc || 0) +
                    (row.employer?.employment || 0) +
                    (row.employer?.industrial || 0);

                  return (
                    <tr key={`${row.month}_${row.uid}`} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/50">
                      <td className="p-3.5 font-bold text-neutral-800 dark:text-neutral-200">{row.uid}</td>
                      <td className="p-3.5 text-right font-medium">{formatCurrency(row.insurable_base || 0)}</td>
                      <td className="p-3.5 text-right">{formatCurrency(row.worker?.pension || 0)}</td>
                      <td className="p-3.5 text-right">{formatCurrency(row.worker?.health || 0)}</td>
                      <td className="p-3.5 text-right">{formatCurrency(row.worker?.ltc || 0)}</td>
                      <td className="p-3.5 text-right">{formatCurrency(row.worker?.employment || 0)}</td>
                      <td className="p-3.5 text-right font-medium">{formatCurrency(employerTotal)}</td>
                      <td className="p-3.5 text-center">
                        {badges.length === 0 ? (
                          <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                            {t('일치')}
                          </span>
                        ) : (
                          <div className="flex flex-wrap justify-center gap-1">
                            {badges.map((b) => (
                              <span
                                key={b}
                                className="inline-block px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-red-500/10 text-red-500 border border-red-500/20"
                              >
                                {b === '국민연금 불일치'
                                  ? t('국민연금 불일치')
                                  : b === '건강보험 불일치'
                                  ? t('건강보험 불일치')
                                  : b === '요양보험 불일치'
                                  ? t('요양보험 불일치')
                                  : b === '고용보험 불일치'
                                  ? t('고용보험 불일치')
                                  : b === '보수총액 불일치'
                                  ? t('보수총액 불일치')
                                  : t('불일치')}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
