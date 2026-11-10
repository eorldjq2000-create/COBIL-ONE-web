'use client';

import { ShieldAlert } from 'lucide-react';
import { formatKstDateTime } from '@/lib/kst';
import { getActionBadge } from './adminLogsHelper';

interface AdminLogsTableProps {
  logs: any[];
  isLoading: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  isLoadingMore?: boolean;
}

export function AdminLogsTable({
  logs,
  isLoading,
  hasMore,
  onLoadMore,
  isLoadingMore,
}: AdminLogsTableProps) {
  return (
    <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 overflow-hidden">
      <div className="overflow-x-auto min-h-[400px]">
        <table className="w-full min-w-[650px] text-left text-sm whitespace-nowrap">
          <thead className="bg-neutral-50 dark:bg-neutral-900/80 border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="font-semibold py-4 px-6 text-neutral-500">일시</th>
              <th className="font-semibold py-4 px-6 text-neutral-500">작업자 (관리자)</th>
              <th className="font-semibold py-4 px-6 text-neutral-500">작업 유형</th>
              <th className="font-semibold py-4 px-6 text-neutral-500">상세 내역</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {isLoading ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <ShieldAlert className="w-8 h-8 text-neutral-300 animate-pulse" />
                    로그 기록을 불러오는 중입니다...
                  </div>
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                  조회된 로그가 없습니다.
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30 transition-colors">
                  <td className="px-6 py-4 text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                    {formatKstDateTime(log.created_at, 'locale') || '-'}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex flex-col">
                      <span className="font-bold text-neutral-900 dark:text-white">
                        {log.operator_name || log.admin_email || '알 수 없음'}
                      </span>
                      <span className="text-xs text-neutral-500 dark:text-neutral-500">
                        UID: {(log.operator_id || log.admin_uid)?.substring(0, 8) || '-'}...
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex px-2.5 py-1 rounded-md text-xs font-bold ${getActionBadge(log.action || log.action_type || '')}`}>
                      {log.action || log.action_type || 'UNKNOWN'}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <span className="text-neutral-700 dark:text-neutral-300">
                      {log.details || '내용 없음'}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {hasMore && onLoadMore && (
        <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 flex justify-center">
          <button
            onClick={onLoadMore}
            disabled={isLoadingMore}
            className="px-4 py-2 text-sm bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-lg text-neutral-700 dark:text-neutral-300 disabled:opacity-50 transition-colors"
          >
            {isLoadingMore ? '불러오는 중...' : '더 보기'}
          </button>
        </div>
      )}
    </div>
  );
}
