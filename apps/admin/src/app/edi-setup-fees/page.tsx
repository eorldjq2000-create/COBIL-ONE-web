'use client';

import React from 'react';
import { useEdiSetupFees } from '@/hooks/useEdiSetupFees';
import { SetupFeeTable } from '@/components/edi-setup-fees/SetupFeeTable';
import { CreditCard, RefreshCw, AlertCircle, Info } from 'lucide-react';

export default function EdiSetupFeesPage() {
  const {
    rows,
    counts,
    truncated,
    view,
    setView,
    loading,
    error,
    isSuperAdmin,
    busyKey,
    changeState,
    reload,
  } = useEdiSetupFees();

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl">
              <CreditCard className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
              EDI 구축비
            </h1>
          </div>
          <div className="mt-2 space-y-1">
            <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              금액·청구서는 앱 밖(견적 → 세금계산서 → 입금)에서 처리합니다
            </p>
            <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              메모는 고객사 화면에도 보일 수 있습니다
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => reload()}
          className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 text-neutral-700 dark:text-neutral-300 rounded-xl transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          새로고침
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-2">
        <button
          type="button"
          onClick={() => setView('queue')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            view === 'queue'
              ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
              : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
        >
          대기열 <span className="ml-1 opacity-75">{counts.queue}</span>
        </button>
        <button
          type="button"
          onClick={() => setView('anomaly')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            view === 'anomaly'
              ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
              : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
        >
          이상{' '}
          <span
            className={`ml-1 font-semibold ${
              counts.anomaly > 0
                ? 'text-red-500 dark:text-red-400 font-bold'
                : 'opacity-75'
            }`}
          >
            {counts.anomaly}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setView('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            view === 'all'
              ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
              : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
        >
          전체
        </button>
      </div>

      {/* Truncated Notice */}
      {truncated && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-300">
          일부만 표시됩니다
        </div>
      )}

      {/* Content */}
      {!isSuperAdmin ? (
        <div className="p-12 text-center text-sm text-neutral-500 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800">
          최고 관리자만 볼 수 있습니다
        </div>
      ) : loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-14 bg-neutral-100 dark:bg-neutral-800/60 rounded-xl animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div className="p-8 text-center text-sm text-red-600 dark:text-red-400 bg-white dark:bg-neutral-900 rounded-xl border border-red-200 dark:border-red-900">
          {error}
        </div>
      ) : (
        <SetupFeeTable
          rows={rows}
          isSuperAdmin={isSuperAdmin}
          busyKey={busyKey}
          onAction={changeState}
        />
      )}
    </div>
  );
}
