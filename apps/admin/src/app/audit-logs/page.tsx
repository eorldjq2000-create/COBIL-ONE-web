'use client';

import { useState, useEffect } from 'react';
import { ShieldAlert, Search, RefreshCcw, FileText } from 'lucide-react';
import { formatKstDateTime } from '@/lib/kst';
import { useAuth } from '@/contexts/AuthContext';
import { auth } from '@/lib/firebase';

export default function AuditLogsPage() {
  const { currentUser } = useAuth();
  const [logs, setLogs] = useState<any[]>([]);
  const [nextCursor, setNextCursor] = useState<{ before: string; beforeId: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const fetchLogs = async (cursor?: { before: string; beforeId: string } | null) => {
    if (cursor) {
      setIsLoadingMore(true);
    } else {
      setIsLoading(true);
    }
    try {
      const token = await (currentUser?.getIdToken?.() || auth.currentUser?.getIdToken?.());
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const params = new URLSearchParams();
      params.set('limit', '100');
      if (cursor) {
        params.set('before', cursor.before);
        params.set('beforeId', cursor.beforeId);
      }

      const res = await fetch(`/api/admin/audit-log?${params.toString()}`, { headers });
      if (!res.ok) throw new Error('FETCH_FAILED');
      const data = await res.json();
      const rows = data.rows || [];
      setLogs((prev) => (cursor ? [...prev, ...rows] : rows));
      setNextCursor(data.next || null);
    } catch (error) {
      console.error('Error fetching admin logs:', error);
    } finally {
      setIsLoading(false);
      setIsLoadingMore(false);
    }
  };

  useEffect(() => {
    fetchLogs(null);
  }, []);

  const filteredLogs = logs.filter(log => {
    const email = (log.operator_name || log.admin_email || '').toLowerCase();
    const action = (log.action || log.action_type || '').toLowerCase();
    const details = (log.details || '').toLowerCase();
    const target = (log.target_id || '').toLowerCase();
    const term = searchTerm.toLowerCase();
    return email.includes(term) || action.includes(term) || details.includes(term) || target.includes(term);
  });

  const getActionColor = (actionType: string) => {
    if (!actionType) return 'text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-neutral-800';
    if (actionType.includes('DELETE') || actionType.includes('BAN') || actionType.includes('REFUND')) return 'text-red-600 bg-red-50 dark:bg-red-900/40 dark:text-red-400';
    if (actionType.includes('CREATE') || actionType.includes('PROMOTE')) return 'text-green-600 bg-green-50 dark:bg-green-900/40 dark:text-green-400';
    if (actionType.includes('UPDATE') || actionType.includes('EXTEND')) return 'text-blue-600 bg-blue-50 dark:bg-blue-900/40 dark:text-blue-400';
    return 'text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-neutral-800';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center">
          <ShieldAlert className="w-6 h-6 mr-2 text-indigo-600" />
          보안 감사 로그 (Audit Trails)
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">관리자들의 시스템 내 주요 활동 내역을 감시하고 추적합니다.</p>
      </div>

      <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 flex items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input 
            type="text" 
            placeholder="관리자 이메일, 액션 종류, 내용 검색..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
          />
        </div>
        <button onClick={() => fetchLogs(null)} className="flex items-center px-4 py-2 text-sm text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-neutral-800/50 hover:bg-gray-200 rounded-lg transition-colors">
          <RefreshCcw className="w-4 h-4 mr-2" />
          새로고침
        </button>
      </div>

      <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-gray-500 dark:text-gray-400">데이터를 불러오는 중입니다...</div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-12 text-center flex flex-col items-center">
            <FileText className="w-12 h-12 text-gray-300 mb-3" />
            <p className="text-gray-500 dark:text-gray-400 text-lg">기록된 감사 로그가 없습니다.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 dark:bg-neutral-800/50 border-b border-gray-100 dark:border-neutral-800">
                  <th className="p-4 text-sm font-semibold text-gray-600 dark:text-gray-400">발생 일시</th>
                  <th className="p-4 text-sm font-semibold text-gray-600 dark:text-gray-400">관리자 계정</th>
                  <th className="p-4 text-sm font-semibold text-gray-600 dark:text-gray-400">액션 종류</th>
                  <th className="p-4 text-sm font-semibold text-gray-600 dark:text-gray-400">대상 ID (Target)</th>
                  <th className="p-4 text-sm font-semibold text-gray-600 dark:text-gray-400">상세 내용</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredLogs.map(log => (
                  <tr key={log.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50/50 transition-colors">
                    <td className="p-4 text-sm text-gray-500 dark:text-gray-400 whitespace-nowrap">
                      {formatKstDateTime(log.created_at, 'locale') || '-'}
                    </td>
                    <td className="p-4">
                      <div className="text-sm font-medium text-gray-900 dark:text-white">{log.operator_name || log.admin_email || '알 수 없음'}</div>
                      <div className="text-xs text-gray-400 font-mono mt-0.5">{(log.operator_id || log.admin_uid)?.substring(0, 8) || '-'}...</div>
                    </td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 text-xs font-medium rounded-full ${getActionColor(log.action || log.action_type || '')}`}>
                        {log.action || log.action_type || 'UNKNOWN'}
                      </span>
                    </td>
                    <td className="p-4 text-sm text-gray-600 dark:text-gray-400 font-mono">
                      {log.target_id || '-'}
                    </td>
                    <td className="p-4 text-sm text-gray-700 dark:text-gray-300">
                      {log.details || '내용 없음'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {nextCursor && (
          <div className="p-4 border-t border-gray-100 dark:border-neutral-800 flex justify-center">
            <button
              onClick={() => fetchLogs(nextCursor)}
              disabled={isLoadingMore}
              className="px-4 py-2 text-sm bg-gray-100 dark:bg-neutral-800 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-200 transition-colors disabled:opacity-50"
            >
              {isLoadingMore ? '불러오는 중...' : '더 보기'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
