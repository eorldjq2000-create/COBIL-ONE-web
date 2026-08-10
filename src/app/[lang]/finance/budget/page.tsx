"use client"

import React from 'react'
import { Wallet, PieChart, ShieldAlert, ArrowRightLeft, DollarSign, Plus, CheckCircle2, AlertTriangle } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { useBudgetControl } from '@/hooks/useBudgetControl'
import BudgetModal from '@/components/finance/BudgetModal'

export default function EnterpriseBudgetPage() {
  const { t, formatCurrency } = useLanguage()
  const {
    budgets,
    logs,
    isLoading,
    showAllocateModal,
    setShowAllocateModal,
    newAlloc,
    setNewAlloc,
    isSubmitting,
    handleAllocate,
    hasCustomPermission,
    canAllocate,
  } = useBudgetControl()

  if (!hasCustomPermission) {
    return (
      <div className="p-8 flex items-center justify-center h-full min-h-[50vh]">
        <div className="bg-white dark:bg-neutral-900 p-8 rounded-xl shadow-sm text-center border border-neutral-200 dark:border-neutral-800">
          <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
        </div>
      </div>
    )
  }

  const totalAllocated = budgets.reduce((sum, b) => sum + b.total_allocated, 0)
  const totalSpent = budgets.reduce((sum, b) => sum + b.spent, 0)
  const usagePercent = totalAllocated > 0 ? Math.min(100, Math.round((totalSpent / totalAllocated) * 100)) : 0

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 text-slate-800 dark:text-white text-xs">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Wallet className="w-5 h-5 text-indigo-500" />
            {t('부서별 실시간 예산 통제 & 지출 추적')}
          </h2>
          <p className="text-neutral-500 font-medium mt-0.5">{t('Firestore 실시간 예산 한도 통제 및 전용/할당 가드')}</p>
        </div>
        {canAllocate && (
          <button
            onClick={() => setShowAllocateModal(true)}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs transition flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> {t('신규 예산 할당')}
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="h-40 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
        </div>
      ) : (
        <>
          {/* 1. 전사 예산 소진 현황 */}
          <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
            <div className="flex justify-between items-center font-bold">
              <span className="text-sm flex items-center gap-1.5">
                <PieChart className="w-4 h-4 text-purple-500" /> {t('전사 예산 집행률')} ({usagePercent}%)
              </span>
              <span className="text-indigo-600 dark:text-indigo-400 font-mono">
                {formatCurrency(totalSpent)} / {formatCurrency(totalAllocated)}
              </span>
            </div>

            <div className="w-full h-4 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden flex">
              <div style={{ width: `${usagePercent}%` }} className="bg-indigo-600 h-full transition-all duration-500" title="확정 집행" />
            </div>

            <div className="flex justify-between text-[11px] text-neutral-500 pt-1 font-medium">
              <span>{t('총 잔여 예산')}: {formatCurrency(totalAllocated - totalSpent)}</span>
              <span>{t('등록 부서 수')}: {budgets.length}개 부서</span>
            </div>
          </div>

          {/* 2. 부서별 예산 현황 카드 리스트 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {budgets.map((b) => {
              const pct = b.total_allocated > 0 ? Math.min(100, Math.round((b.spent / b.total_allocated) * 100)) : 0
              return (
                <div key={b.id} className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-sm text-neutral-900 dark:text-neutral-100">{b.department}</span>
                    <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">{pct}% 소진</span>
                  </div>
                  <div className="w-full h-2.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-indigo-500 to-purple-600 transition-all duration-500" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex justify-between text-xs pt-1">
                    <span className="text-neutral-400">{t('집행액')}: <strong>{formatCurrency(b.spent)}</strong></span>
                    <span className="text-neutral-400">{t('한도액')}: <strong>{formatCurrency(b.total_allocated)}</strong></span>
                  </div>
                </div>
              )
            })}
          </div>

          {/* 3. 최근 지출 증빙 로그 */}
          <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
            <h3 className="font-bold text-sm flex items-center gap-1.5 text-neutral-900 dark:text-neutral-100">
              <DollarSign className="w-4 h-4 text-emerald-500" /> {t('실시간 지출 증빙 내역')}
            </h3>
            {logs.length === 0 ? (
              <div className="py-6 text-center text-neutral-400">{t('기록된 지출 내역이 없습니다.')}</div>
            ) : (
              <div className="space-y-2">
                {logs.slice(0, 5).map((log) => (
                  <div key={log.id} className="p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl flex justify-between items-center">
                    <div>
                      <span className="font-bold text-neutral-900 dark:text-neutral-100">{log.desc}</span>
                      <p className="text-[11px] text-neutral-400">{log.department} • {log.date}</p>
                    </div>
                    <span className="font-bold font-mono text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(log.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* 신규 예산 할당 모달 */}
      <BudgetModal
        isOpen={showAllocateModal}
        onClose={() => setShowAllocateModal(false)}
        onSubmit={handleAllocate}
        newAlloc={newAlloc}
        setNewAlloc={setNewAlloc}
        isSubmitting={isSubmitting}
      />
    </div>
  )
}

