'use client';

import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import type { CostVarianceResult, MonthlyCostRun } from '@/lib/costing/types';
import { formatKrw, formatVarianceKrw } from './costFormatters';
import { VarianceDetailModal } from './VarianceDetailModal';

export function MonthlyActualTab() {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [month, setMonth] = useState<string>('2026-10');
  const [runData, setRunData] = useState<MonthlyCostRun | null>(null);
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [notLockedMessage, setNotLockedMessage] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<CostVarianceResult | null>(null);

  const fetchRun = async (targetMonth: string) => {
    setLoading(true);
    setNotLockedMessage(null);
    try {
      const res = await apiFetch(`/api/costing/runs/${targetMonth}`);
      if (res.status === 404) {
        setRunData(null);
        return;
      }
      if (!res.ok) throw new Error('조회 실패');
      const data = await res.json();
      setRunData(data.run || null);
    } catch {
      setRunData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRun(month);
  }, [month, apiFetch]);

  const handleExecute = async () => {
    setExecuting(true);
    setNotLockedMessage(null);
    try {
      const res = await apiFetch(`/api/costing/runs/${month}`, { method: 'POST' });
      const data = await res.json();

      if (res.status === 409) {
        setNotLockedMessage(data.error || t('해당 월의 회계 마감 후 계산할 수 있습니다.'));
        toast.error(data.error || t('회계 마감이 필요합니다.'));
        return;
      }

      if (!res.ok) {
        throw new Error(data.error || '계산 실패');
      }

      setRunData(data.run);
      const ordersCount = data.run?.orders?.length ?? 0;
      if (ordersCount === 0) {
        toast.info(t('대상 없음'));
      } else {
        toast.success(t('월 실제원가 계산 및 차이분석이 완료되었습니다.'));
      }
    } catch {
      toast.error(t('원가 계산 중 오류가 발생했습니다.'));
    } finally {
      setExecuting(false);
    }
  };

  const handleExcelExport = () => {
    if (!runData) return;
    window.open(`/api/costing/runs/${month}/export`, '_blank');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-lg border px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <button
            type="button"
            onClick={handleExecute}
            disabled={executing}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {executing ? t('계산 중...') : t('계산')}
          </button>
          {runData && (
            <>
              <button
                type="button"
                onClick={handleExcelExport}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {t('엑셀 내보내기')}
              </button>
              <div className="flex items-center gap-2 text-xs">
                <span
                  data-testid="cost-run-status"
                  className={`rounded-full px-2.5 py-1 font-semibold ${
                    runData.status === 'CONFIRMED'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  }`}
                >
                  {runData.status === 'CONFIRMED' ? t('확정') : t('초안')}
                </span>
                {((runData.excluded_count ?? runData.excluded_orders?.length ?? 0) > 0) && (
                  <span
                    data-testid="cost-run-excluded-count"
                    className="rounded-full bg-rose-100 px-2 py-0.5 font-medium text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                  >
                    {t('제외')} {runData.excluded_count ?? runData.excluded_orders?.length}{t('건')}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {notLockedMessage && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          ⚠️ {notLockedMessage}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">{t('데이터를 불러오는 중입니다...')}</div>
      ) : !runData ? (
        <div className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {t('해당 월의 원가 실행 기록이 없습니다. [계산] 버튼을 눌러 실행하세요.')}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-slate-50 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">{t('생산지시')}</th>
                <th className="px-4 py-3">{t('제품')}</th>
                <th className="px-4 py-3 text-right">{t('수량')}</th>
                <th className="px-4 py-3 text-right">{t('표준')}</th>
                <th className="px-4 py-3 text-right">{t('실제')}</th>
                <th className="px-4 py-3 text-right">{t('차이')}</th>
                <th className="px-4 py-3 text-center">{t('주원인')}</th>
              </tr>
            </thead>
            <tbody>
              {runData.orders.map((o) => (
                <tr
                  key={o.order_id}
                  onClick={() => setSelectedOrder(o)}
                  className="cursor-pointer border-b transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                >
                  <td className="px-4 py-3 font-mono text-xs">{o.order_id}</td>
                  <td className="px-4 py-3 font-medium">{o.product_name}</td>
                  <td className="px-4 py-3 text-right">{o.quantity}</td>
                  <td className="px-4 py-3 text-right">{formatKrw(o.standard_total_cost)}</td>
                  <td className="px-4 py-3 text-right">{formatKrw(o.actual_total_cost)}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${o.total_variance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {formatVarianceKrw(o.total_variance)}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">{o.primary_cause}</span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t bg-slate-50 font-bold dark:border-slate-800 dark:bg-slate-800/50">
              <tr>
                <td colSpan={2} className="px-4 py-3">{t('합계')}</td>
                <td className="px-4 py-3 text-right">{runData.orders.reduce((sum, o) => sum + o.quantity, 0)}</td>
                <td className="px-4 py-3 text-right">{formatKrw(runData.total_standard_cost)}</td>
                <td className="px-4 py-3 text-right">{formatKrw(runData.total_actual_cost)}</td>
                <td className={`px-4 py-3 text-right ${runData.total_variance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{formatVarianceKrw(runData.total_variance)}</td>
                <td className="px-4 py-3 text-center">-</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <VarianceDetailModal
        isOpen={!!selectedOrder}
        onClose={() => setSelectedOrder(null)}
        order={selectedOrder}
      />
    </div>
  );
}
