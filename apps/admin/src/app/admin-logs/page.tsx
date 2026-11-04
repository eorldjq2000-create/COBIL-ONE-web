'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, orderBy, onSnapshot, limit, where } from 'firebase/firestore';
import { History, Search, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { formatKstDateTime } from '@/lib/kst';

export default function AdminLogsPage() {
  const { appUser } = useAuth();
  const router = useRouter();
  const [logs, setLogs] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // 1. 보안 체크: 최고 관리자(eorldjq2000@gmail.com)가 아니면 접근 차단
  useEffect(() => {
    if (appUser && appUser.email !== 'eorldjq2000@gmail.com') {
      toast.error('권한이 없습니다.');
      router.push('/');
    }
  }, [appUser, router]);

  // 2. 데이터 가져오기: AdminLogs 컬렉션
  useEffect(() => {
    if (!appUser || appUser.email !== 'eorldjq2000@gmail.com') return;

    setIsLoading(true);
    let q = query(collection(db, 'AdminLogs'), orderBy('created_at', 'desc'), limit(500));
    
    // ③ 백엔드 레벨 1차 날짜 필터링 (비용/성능 최적화)
    if (startDate) {
      const startOfDay = new Date(startDate);
      startOfDay.setHours(0, 0, 0, 0);
      q = query(
        collection(db, 'AdminLogs'),
        orderBy('created_at', 'desc'),
        where('created_at', '>=', startOfDay),
        limit(500)
      );
    }
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedLogs: any[] = [];
      snapshot.forEach((docSnap) => {
        fetchedLogs.push({ id: docSnap.id, ...docSnap.data() });
      });
      setLogs(fetchedLogs);
      setIsLoading(false);
    }, (error) => {
      console.error('Failed to fetch admin logs', error);
      toast.error('활동 로그를 불러오는데 실패했습니다.');
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [appUser]);

  const getActionBadge = (actionType: string) => {
    if (actionType.includes('BAN') || actionType.includes('DELETE') || actionType.includes('DEMOTE')) {
      return 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400';
    }
    if (actionType.includes('CREATE') || actionType.includes('PROMOTE') || actionType.includes('ASSIGN')) {
      return 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400';
    }
    if (actionType.includes('ADJUST') || actionType.includes('UPDATE')) {
      return 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400';
    }
    return 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400';
  };

  // ① endDate 시간 보정 및 ② Null Safety 전체 검색 적용
  const filteredLogs = logs.filter(log => {
    // 1. 날짜 범위 확인 (endDate까지 포괄)
    let isWithinDate = true;
    if (startDate || endDate) {
      const logTime = log.created_at?.seconds ? log.created_at.seconds * 1000 : new Date(log.created_at).getTime();
      const start = startDate ? new Date(startDate).setHours(0, 0, 0, 0) : -Infinity;
      const end = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : Infinity;
      if (logTime < start || logTime > end) {
        isWithinDate = false;
      }
    }
    
    if (!isWithinDate) return false;

    // 2. 검색어 확인 (Null Safety)
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    const searchTargets = [
      log.admin_email,
      log.action_type,
      log.details,
      log.admin_uid
    ];
    return searchTargets.some(field => field?.toLowerCase().includes(term));
  });

  // 접근 권한이 없으면 빈 화면 반환 (리다이렉션 중)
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
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                    조회된 로그가 없습니다.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30 transition-colors">
                    <td className="px-6 py-4 text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {formatKstDateTime(log.created_at, 'locale') || '-'}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col">
                        <span className="font-bold text-neutral-900 dark:text-white">
                          {log.admin_email || '알 수 없음'}
                        </span>
                        <span className="text-xs text-neutral-500 dark:text-neutral-500">
                          UID: {log.admin_uid?.substring(0, 8)}...
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex px-2.5 py-1 rounded-md text-xs font-bold ${getActionBadge(log.action_type || '')}`}>
                        {log.action_type || 'UNKNOWN'}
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
      </div>
    </div>
  );
}
