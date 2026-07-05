'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, orderBy, limit, getDocs } from 'firebase/firestore';
import { ShieldAlert, Search, RefreshCcw, FileText } from 'lucide-react';

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  const fetchLogs = async () => {
    setIsLoading(true);
    try {
      const q = query(collection(db, 'AdminLogs'), orderBy('created_at', 'desc'), limit(100));
      const snapshot = await getDocs(q);
      const fetchedLogs: any[] = [];
      snapshot.forEach(doc => fetchedLogs.push({ id: doc.id, ...doc.data() }));
      setLogs(fetchedLogs);
    } catch (error) {
      console.error('Error fetching admin logs:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const filteredLogs = logs.filter(log => 
    log.admin_email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    log.action_type?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    log.details?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    log.target_id?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const formatDate = (timestamp: any) => {
    if (!timestamp) return '-';
    const date = timestamp.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp);
    return date.toLocaleString('ko-KR');
  };

  const getActionColor = (actionType: string) => {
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
        <button onClick={fetchLogs} className="flex items-center px-4 py-2 text-sm text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-neutral-800/50 hover:bg-gray-200 rounded-lg transition-colors">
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
            <table className="w-full text-left border-collapse">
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
                      {formatDate(log.created_at)}
                    </td>
                    <td className="p-4">
                      <div className="text-sm font-medium text-gray-900 dark:text-white">{log.admin_email}</div>
                      <div className="text-xs text-gray-400 font-mono mt-0.5">{log.admin_uid}</div>
                    </td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 text-xs font-medium rounded-full ${getActionColor(log.action_type)}`}>
                        {log.action_type}
                      </span>
                    </td>
                    <td className="p-4 text-sm text-gray-600 dark:text-gray-400 font-mono">
                      {log.target_id}
                    </td>
                    <td className="p-4 text-sm text-gray-700 dark:text-gray-300">
                      {log.details}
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
