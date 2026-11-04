'use client';

import { Edit2, Trash2, CheckCircle2, X } from 'lucide-react';
import { formatKstDateTime } from '@/lib/kst';
import { SystemNotice } from './systemNoticeTypes';

interface SystemNoticesTableProps {
  notices: SystemNotice[];
  isLoading: boolean;
  onToggleActive: (id: string, currentStatus: boolean) => void;
  onEdit: (notice: SystemNotice) => void;
  onDelete: (id: string, title: string) => void;
}

export function SystemNoticesTable({
  notices,
  isLoading,
  onToggleActive,
  onEdit,
  onDelete,
}: SystemNoticesTableProps) {
  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[650px] text-left text-sm whitespace-nowrap">
          <thead className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="px-6 py-4 font-bold text-neutral-500 w-16">상태</th>
              <th className="px-6 py-4 font-bold text-neutral-500">제목</th>
              <th className="px-6 py-4 font-bold text-neutral-500 w-48">등록일</th>
              <th className="px-6 py-4 font-bold text-neutral-500 text-right w-32">관리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {isLoading ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-neutral-500 animate-pulse">데이터를 불러오는 중입니다...</td>
              </tr>
            ) : notices.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-12 text-center text-neutral-500">등록된 공지사항이 없습니다.</td>
              </tr>
            ) : (
              notices.map((notice) => (
                <tr key={notice.id} className={`hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors ${!notice.is_active ? 'opacity-60' : ''}`}>
                  <td className="px-6 py-4">
                    <button 
                      onClick={() => onToggleActive(notice.id, notice.is_active)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors flex items-center gap-1.5 ${
                        notice.is_active 
                          ? 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800'
                          : 'bg-neutral-100 text-neutral-500 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700'
                      }`}
                      title="클릭하여 상태 변경"
                    >
                      {notice.is_active ? <CheckCircle2 className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                      {notice.is_active ? '표시 중' : '숨김'}
                    </button>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      {notice.is_urgent && (
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-red-100 text-red-600 rounded">긴급</span>
                      )}
                      <span className="font-semibold text-neutral-900 dark:text-white truncate max-w-[400px]">
                        {notice.title}
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-neutral-500">
                    {formatKstDateTime(notice.created_at, 'locale')}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => onEdit(notice)}
                        className="p-2 text-blue-600 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 rounded-lg transition-colors"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onDelete(notice.id, notice.title)}
                        className="p-2 text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-900/30 dark:hover:bg-red-900/50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
