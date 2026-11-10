'use client';

import { useState, useEffect } from 'react';
import { History, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { filterAdminLogs } from './adminLogsHelper';
import { AdminLogsTable } from './AdminLogsTable';

export default function AdminLogsPage() {
  const { appUser, currentUser } = useAuth();
  const router = useRouter();
  const [logs, setLogs] = useState<any[]>([]);
  const [nextCursor, setNextCursor] = useState<{ before: string; beforeId: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const userEmail = appUser?.email;

  useEffect(() => {
    if (userEmail && userEmail !== 'eorldjq2000@gmail.com') {
      toast.error('권한이 없습니다.');
      router.push('/');
    }
  }, [userEmail, router]);

  const loadLogs = async (cursor?: { before: string; beforeId: string } | null) => {
    if (cursor) {
      setIsLoadingMore(true);
    } else {
      setIsLoading(true);
    }

    try {
      const token = await currentUser?.getIdToken?.();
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
      console.error('Failed to fetch admin logs', error);
      toast.error('활동 로그를 불러오는데 실패했습니다.');
    } finally {
      setIsLoading(false);
      setIsLoadingMore(false);
    }
  };

  useEffect(() => {
    if (userEmail !== 'eorldjq2000@gmail.com') return;
    loadLogs(null);
  }, [userEmail]);

  const filteredLogs = filterAdminLogs(logs, startDate, endDate, searchTerm);

  if (!appUser || appUser.email !== 'eorldjq2000@gmail.com') return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <History className="w-6 h-6 text-indigo-500" />
            활동 로그
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            관리자 팀원들이 시스템에서 수행한 모든 중요 작업 내역(Audit Log)을 모니터링합니다.
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <input 
            type="date" 
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm text-neutral-700 dark:text-neutral-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
          <span className="text-neutral-400">~</span>
          <input 
            type="date" 
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm text-neutral-700 dark:text-neutral-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input 
            type="text" 
            placeholder="이메일, 작업 유형, 상세 내역, UID 전체 검색..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg focus:ring-2 focus:ring-indigo-500/50 outline-none transition-all text-sm"
          />
        </div>
      </div>

      <AdminLogsTable
        logs={filteredLogs}
        isLoading={isLoading}
        hasMore={!!nextCursor}
        onLoadMore={() => loadLogs(nextCursor)}
        isLoadingMore={isLoadingMore}
      />
    </div>
  );
}
