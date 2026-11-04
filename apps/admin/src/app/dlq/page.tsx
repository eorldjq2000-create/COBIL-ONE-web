'use client';

import { useAdminDlq } from '@/hooks/useAdminDlq';
import {
  AlertTriangle,
  RotateCw,
  CheckCircle2,
  Clock,
  Building,
  Layers,
  AlertCircle,
  Loader2,
} from 'lucide-react';

export default function DlqPage() {
  const {
    items,
    isLoading,
    isRefreshing,
    truncated,
    resolvingId,
    fetchDlq,
    resolveItem,
  } = useAdminDlq();

  const formatKst = (ms: number) => {
    try {
      return new Date(ms).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
    } catch {
      return '-';
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 rounded-xl">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
              실패 대기열 (DLQ)
            </h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              플랫폼 전체의 미해결 실패 기록을 확인하고 원인 파악 후 해결 표시합니다.
            </p>
          </div>
        </div>

        <button
          onClick={() => fetchDlq(true)}
          disabled={isLoading || isRefreshing}
          className={[
            'flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl',
            'bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300',
            'border border-neutral-200 dark:border-neutral-700',
            'hover:bg-neutral-50 dark:hover:bg-neutral-700/50 transition-colors disabled:opacity-50',
          ].join(' ')}
        >
          <RotateCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          새로고침
        </button>
      </div>

      {/* Truncated Notice */}
      {truncated && (
        <div
          className={[
            'flex items-center gap-2 px-4 py-3 rounded-xl text-xs',
            'bg-amber-50 dark:bg-amber-950/30',
            'border border-amber-200 dark:border-amber-800/50',
            'text-amber-800 dark:text-amber-300',
          ].join(' ')}
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>미해결 항목이 많아 최근 100건만 표시 중입니다.</span>
        </div>
      )}

      {/* Content Table */}
      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20 text-neutral-400">
            <Loader2 className="w-8 h-8 animate-spin mb-3 text-neutral-500" />
            <p className="text-sm">실패 대기열을 불러오는 중입니다...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-neutral-400">
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mb-3" />
            <p className="text-base font-semibold text-neutral-800 dark:text-neutral-200">
              미해결 실패 항목이 없습니다
            </p>
            <p className="text-xs text-neutral-500 mt-1">모든 트랜잭션과 릴레이가 정상입니다.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead
                className={[
                  'bg-neutral-50 dark:bg-neutral-800/50',
                  'text-neutral-500 dark:text-neutral-400 text-xs uppercase',
                  'border-b border-neutral-200 dark:border-neutral-800',
                ].join(' ')}
              >
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold w-48">
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" /> 발생 시각 (KST)
                    </span>
                  </th>
                  <th scope="col" className="px-5 py-3 font-semibold w-36">
                    <span className="flex items-center gap-1.5">
                      <Building className="w-3.5 h-3.5" /> 회사
                    </span>
                  </th>
                  <th scope="col" className="px-5 py-3 font-semibold w-44">
                    <span className="flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5" /> 출처
                    </span>
                  </th>
                  <th scope="col" className="px-5 py-3 font-semibold">
                    실패 사유
                  </th>
                  <th scope="col" className="px-5 py-3 font-semibold w-28 text-right">
                    관리
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-neutral-700 dark:text-neutral-300">
                {items.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-neutral-50/60 dark:hover:bg-neutral-800/40 transition-colors"
                  >
                    <td className="px-5 py-3.5 text-xs font-mono text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                      {formatKst(item.created_at)}
                    </td>
                    <td className="px-5 py-3.5 text-xs whitespace-nowrap">
                      {item.company_code ? (
                        <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                          {item.company_code}
                        </span>
                      ) : (
                        <span
                          className={[
                            'inline-flex items-center px-2 py-0.5 rounded text-xs font-medium',
                            'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400',
                          ].join(' ')}
                        >
                          플랫폼
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-xs font-mono text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                      {item.source}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-neutral-800 dark:text-neutral-200 break-all">
                      {item.error_reason || '-'}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        onClick={() => resolveItem(item.id)}
                        disabled={resolvingId === item.id}
                        className={[
                          'px-3 py-1.5 text-xs font-medium rounded-lg',
                          'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400',
                          'hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors',
                          'disabled:opacity-50 inline-flex items-center gap-1.5',
                        ].join(' ')}
                      >
                        {resolvingId === item.id ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            처리 중
                          </>
                        ) : (
                          '해결 표시'
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
