'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { RefreshCw, Search, Clock, CheckCircle2, AlertTriangle, Layers } from 'lucide-react';
import { CronTable, CronSummaryItem } from '@/components/crons/CronTable';
import { CronRunDrawer } from '@/components/crons/CronRunDrawer';

export default function CronsPage() {
  const { currentUser } = useAuth();
  const [crons, setCrons] = useState<CronSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OK' | 'FAIL' | 'IDLE'>('ALL');
  const [selectedCron, setSelectedCron] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);

  const fetchCrons = async () => {
    setLoading(true);
    try {
      const idToken = await currentUser?.getIdToken();
      setToken(idToken || null);
      const res = await fetch('/api/admin/crons', {
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setCrons(data.crons || []);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCrons();
  }, [currentUser]);

  const filteredCrons = crons.filter((c) => {
    const matchesSearch = c.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || c.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const okCount = crons.filter((c) => c.status === 'OK').length;
  const failCount = crons.filter((c) => c.status === 'FAIL').length;
  const idleCount = crons.filter((c) => c.status === 'IDLE').length;

  return (
    <div className="p-8 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <Layers className="w-7 h-7 text-indigo-600 dark:text-indigo-400" />
            크론·배치 모니터
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            고객앱 및 관리자 정기 배치 실행 현황 모니터링 (연속 3회 실패 시 자동 경보)
          </p>
        </div>
        <button
          onClick={fetchCrons}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-100 rounded-xl text-sm font-medium transition-colors shadow-sm disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          새로고침
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
          <span className="text-xs font-semibold text-neutral-500">전체 크론 작업</span>
          <p className="text-2xl font-bold text-neutral-900 dark:text-white mt-2">{crons.length}개</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-emerald-200/60 dark:border-emerald-900/40 shadow-sm">
          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> 24시간 내 정상
          </span>
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-2">{okCount}개</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-rose-200/60 dark:border-rose-900/40 shadow-sm">
          <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" /> 최근 실패
          </span>
          <p className="text-2xl font-bold text-rose-700 dark:text-rose-400 mt-2">{failCount}개</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
          <span className="text-xs font-semibold text-neutral-500 flex items-center gap-1.5">
            <Clock className="w-4 h-4" /> 24시간 이상 미실행
          </span>
          <p className="text-2xl font-bold text-neutral-700 dark:text-neutral-300 mt-2">{idleCount}개</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
          <input
            type="text"
            placeholder="크론 작업명 검색..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div className="flex gap-1.5 w-full sm:w-auto">
          {(['ALL', 'OK', 'FAIL', 'IDLE'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setStatusFilter(mode)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                statusFilter === mode
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300'
              }`}
            >
              {mode === 'ALL' ? '전체' : mode === 'OK' ? '정상' : mode === 'FAIL' ? '실패' : '미실행'}
            </button>
          ))}
        </div>
      </div>

      <CronTable crons={filteredCrons} onSelectCron={(name) => setSelectedCron(name)} />

      <CronRunDrawer
        cronName={selectedCron}
        token={token}
        onClose={() => setSelectedCron(null)}
      />
    </div>
  );
}
