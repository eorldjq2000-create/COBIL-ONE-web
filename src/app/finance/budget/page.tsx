'use client';

import { useLanguage } from "@/contexts/LanguageContext";
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { Plus, AlertCircle, TrendingUp } from 'lucide-react';
import { useBudgetControl } from '@/hooks/useBudgetControl';
import BudgetModal from '@/components/finance/BudgetModal';

export default function BudgetControlPage() {
  const { t, formatCurrency } = useLanguage();
  const {
    budgets,
    logs,
    isLoading,
    year,
    setYear,
    showAllocateModal,
    setShowAllocateModal,
    newAlloc,
    setNewAlloc,
    isSubmitting,
    handleAllocate,
    hasCustomPermission,
  } = useBudgetControl();

  if (!hasCustomPermission) {
    return (
      <div className="p-8 flex items-center justify-center h-full min-h-[50vh]">
        <div className="bg-white dark:bg-neutral-900 p-8 rounded-xl shadow-sm text-center border border-neutral-200 dark:border-neutral-800">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
          <p className="text-gray-500 dark:text-neutral-400">{t('스마트 회계 및 세무 모듈에 접근할 수 있는 권한이 없습니다.')}</p>
        </div>
      </div>
    );
  }

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />{t('예산 통제 대시보드')}
            </h1>
            <p className="text-gray-500 dark:text-neutral-400 mt-1">{t('부서별 예산 한도 설정 및 실시간 지출 트랜잭션 추적')}</p>
          </div>
          <div className="flex gap-3">
            <select value={year} onChange={(e) => setYear(e.target.value)} className="px-4 py-2 bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded-xl text-sm outline-none">
              <option value="2026">2026{t('년도')}</option>
              <option value="2025">2025{t('년도')}</option>
            </select>
            <button onClick={() => setShowAllocateModal(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm transition">
              <Plus className="w-4 h-4" />{t('신규 예산 할당')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {isLoading ? (
            <div className="h-36 bg-neutral-100 dark:bg-neutral-800 rounded-2xl animate-pulse col-span-full" />
          ) : budgets.length === 0 ? (
            <div className="col-span-full p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 space-y-3">
              <AlertCircle className="w-10 h-10 text-neutral-400 mx-auto" />
              <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('등록된 부서별 예산이 없습니다.')}</p>
            </div>
          ) : (
            budgets.map((b) => {
              const usagePercent = b.total_allocated > 0 ? Math.round((b.spent / b.total_allocated) * 100) : 0;
              return (
                <div key={b.id} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
                  <div className="flex justify-between items-center">
                    <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">{b.department}</h3>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-black ${usagePercent >= 90 ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300" : "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"}`}>
                      {usagePercent}% {t('집행')}
                    </span>
                  </div>
                  <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-2.5 rounded-full overflow-hidden">
                    <div className={`h-full transition-all ${usagePercent >= 90 ? "bg-rose-500" : "bg-indigo-600"}`} style={{ width: `${Math.min(usagePercent, 100)}%` }} />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                    <div><p className="text-neutral-400">{t('총 할당액')}</p><p className="font-bold text-neutral-800 dark:text-neutral-200">{formatCurrency ? formatCurrency(b.total_allocated) : `₩${b.total_allocated.toLocaleString()}`}</p></div>
                    <div className="text-right"><p className="text-neutral-400">{t('잔여 가용 예산')}</p><p className={`font-bold ${b.remaining < 0 ? "text-rose-600" : "text-emerald-600"}`}>{formatCurrency ? formatCurrency(b.remaining) : `₩${b.remaining.toLocaleString()}`}</p></div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
          <h3 className="font-extrabold text-base text-neutral-900 dark:text-white border-b border-neutral-200 dark:border-neutral-800 pb-4">{t('최근 부서별 예산 집행 거래 대장')}</h3>
          {logs.length === 0 ? (
            <p className="text-xs text-neutral-400 italic text-center py-6">{t('최근 기록된 지출 예산 트랜잭션이 없습니다.')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400 font-extrabold uppercase">
                    <th className="py-2.5 px-3">{t('일자')}</th>
                    <th className="py-2.5 px-3">{t('부서/분류')}</th>
                    <th className="py-2.5 px-3">{t('적요 내용')}</th>
                    <th className="py-2.5 px-3 text-right">{t('집행 금액')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="py-3 px-3 text-neutral-500">{log.date}</td>
                      <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white">{log.department}</td>
                      <td className="py-3 px-3 text-neutral-600 dark:text-neutral-400">{log.desc}</td>
                      <td className="py-3 px-3 text-right font-black text-rose-600">{formatCurrency ? formatCurrency(log.amount) : `₩${log.amount.toLocaleString()}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <BudgetModal
        isOpen={showAllocateModal}
        onClose={() => setShowAllocateModal(false)}
        onSubmit={handleAllocate}
        newAlloc={newAlloc}
        setNewAlloc={setNewAlloc}
        isSubmitting={isSubmitting}
      />
    </SubscriptionGuard>
  );
}
