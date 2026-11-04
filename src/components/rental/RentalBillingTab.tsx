import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { RentalBillingRecord } from '@/lib/rental/types';
import { formatCurrency } from './RentalNumberFormat';
import { Receipt, AlertCircle, Play } from 'lucide-react';

interface Props {
  billings: RentalBillingRecord[];
  loading: boolean;
  onRunMonthlyBilling: (month: string) => Promise<void>;
}

export function RentalBillingTab({ billings, loading, onRunMonthlyBilling }: Props) {
  const { t } = useLanguage();
  const [selectedMonth, setSelectedMonth] = useState('2026-11');
  const [running, setRunning] = useState(false);

  const handleRun = async () => {
    setRunning(true);
    try {
      await onRunMonthlyBilling(selectedMonth);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl">
        <div className="flex items-center gap-3">
          <Receipt className="w-5 h-5 text-indigo-600" />
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-white">
              {t('정기 청구 일괄 실행 (회계 전표 연동)')}
            </h3>
            <p className="text-xs text-gray-500">
              {t('당월 대상 계약의 매출·지급 전표를 자동 생성하며 월 마감 검사를 수행합니다.')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="text-xs border p-2 rounded-lg bg-transparent dark:border-neutral-700"
          />
          <button
            type="button"
            disabled={running || loading}
            onClick={handleRun}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{running ? t('실행 중...') : t('청구 생성')}</span>
          </button>
        </div>
      </div>

      <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 p-3 rounded-lg flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>{t('주의: 해당 월이 회계 마감된 경우 전표 생성이 차단되며 409 오류가 발생합니다.')}</span>
      </div>

      <div className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-white dark:bg-neutral-900">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-gray-50 dark:bg-neutral-850 border-b border-gray-200 dark:border-neutral-800 text-gray-500">
              <tr>
                <th className="p-3">{t('계약번호')}</th>
                <th className="p-3">{t('청구월')}</th>
                <th className="p-3">{t('공급가액')}</th>
                <th className="p-3">{t('부가세')}</th>
                <th className="p-3">{t('합계금액')}</th>
                <th className="p-3">{t('상태')}</th>
                <th className="p-3">{t('전표번호')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-gray-400">
                    {t('청구 내역 로딩 중...')}
                  </td>
                </tr>
              ) : billings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-gray-400">
                    {t('생성된 청구 내역이 없습니다.')}
                  </td>
                </tr>
              ) : (
                billings.map((b) => (
                  <tr key={b.id} className="hover:bg-gray-50 dark:hover:bg-neutral-850">
                    <td className="p-3 font-medium text-gray-900 dark:text-white">{b.contract_no}</td>
                    <td className="p-3 text-gray-600 dark:text-gray-300">{b.billing_month}</td>
                    <td className="p-3 text-gray-600 dark:text-gray-300">{formatCurrency(b.amount)}</td>
                    <td className="p-3 text-gray-600 dark:text-gray-300">{formatCurrency(b.vat)}</td>
                    <td className="p-3 font-bold text-indigo-600 dark:text-indigo-400">{formatCurrency(b.total_amount)}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded text-[11px] bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">
                        {b.status}
                      </span>
                    </td>
                    <td className="p-3 text-gray-400 font-mono text-[11px]">{b.voucher_id || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
