'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { RefreshCw, Database, ShieldCheck, Plus, CheckCircle2, AlertTriangle } from 'lucide-react';
import { BackupCalendar, BackupRunSummary } from '@/components/backups/BackupCalendar';
import { DrillWarningBanner } from '@/components/backups/DrillWarningBanner';
import { DrillFormDialog } from '@/components/backups/DrillFormDialog';
import { DrillHistoryTable, RestoreDrillItem } from '@/components/backups/DrillHistoryTable';

export default function BackupsPage() {
  const { currentUser } = useAuth();
  const [backups, setBackups] = useState<BackupRunSummary[]>([]);
  const [drills, setDrills] = useState<RestoreDrillItem[]>([]);
  const [currentQuarter, setCurrentQuarter] = useState('2026Q4');
  const [warning, setWarning] = useState(false);
  const [daysLeft, setDaysLeft] = useState(0);
  const [quarterCompleted, setQuarterCompleted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const idToken = await currentUser?.getIdToken();
      setToken(idToken || null);
      const res = await fetch('/api/admin/restore-drills', {
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setBackups(data.backups || []);
        setDrills(data.drills || []);
        setCurrentQuarter(data.current_quarter || '2026Q4');
        setWarning(data.warning === true);
        setDaysLeft(data.days_left || 0);
        setQuarterCompleted(data.current_quarter_completed === true);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [currentUser]);

  const successBackups = backups.filter((b) => b.ok).length;
  const backupSuccessRate = backups.length > 0 ? Math.round((successBackups / backups.length) * 100) : 100;

  return (
    <div className="p-8 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <Database className="w-7 h-7 text-indigo-600 dark:text-indigo-400" />
            백업·복구 모니터링 (DPA 부속서 3)
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Firestore 일일 백업 이력 30일 달력 및 분기 정기 복구 연습 이력 관리
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchData}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 rounded-xl text-xs font-medium transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            새로고침
          </button>
          <button
            onClick={() => setIsFormOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-medium transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" />
            복구 연습 기록
          </button>
        </div>
      </div>

      <DrillWarningBanner
        warning={warning}
        currentQuarter={currentQuarter}
        daysLeft={daysLeft}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
          <span className="text-xs font-semibold text-neutral-500">이번 분기 복구 연습</span>
          <div className="flex items-center gap-2 mt-2">
            {quarterCompleted ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold text-lg">
                <CheckCircle2 className="w-5 h-5" /> 완료 ({currentQuarter})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-bold text-lg">
                <AlertTriangle className="w-5 h-5" /> 미완료 ({currentQuarter})
              </span>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
          <span className="text-xs font-semibold text-neutral-500">최근 30일 백업 성공률</span>
          <p className="text-2xl font-bold text-neutral-900 dark:text-white mt-2">
            {backupSuccessRate}%
            <span className="text-xs font-normal text-neutral-400 ml-2">({successBackups}/{backups.length}회)</span>
          </p>
        </div>

        <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
          <span className="text-xs font-semibold text-neutral-500">누적 복구 연습 건수</span>
          <p className="text-2xl font-bold text-neutral-900 dark:text-white mt-2">{drills.length}건</p>
        </div>
      </div>

      <BackupCalendar backups={backups} />

      <div className="space-y-3">
        <h2 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-indigo-500" />
          분기 복구 연습 이력 ({drills.length}건)
        </h2>
        <DrillHistoryTable drills={drills} />
      </div>

      <DrillFormDialog
        isOpen={isFormOpen}
        currentQuarter={currentQuarter}
        token={token}
        onClose={() => setIsFormOpen(false)}
        onSuccess={fetchData}
      />
    </div>
  );
}
