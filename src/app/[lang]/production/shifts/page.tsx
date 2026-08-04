'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, CalendarDays, Clock, Users, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';

type ShiftType = 'DAY' | 'NIGHT' | 'OFF';

interface WorkerShift {
  id: string;
  name: string;
  team: string;
  weeklyHours: number;
  pattern: ShiftType[];
}

const INITIAL_WORKERS: WorkerShift[] = [
  { id: 'W-01', name: '김철수', team: '생산 A조', weeklyHours: 40, pattern: ['DAY', 'DAY', 'NIGHT', 'NIGHT', 'OFF', 'OFF', 'DAY'] },
  { id: 'W-02', name: '이영희', team: '생산 B조', weeklyHours: 48, pattern: ['NIGHT', 'NIGHT', 'OFF', 'OFF', 'DAY', 'DAY', 'NIGHT'] },
  { id: 'W-03', name: '박민수', team: '품질 C조', weeklyHours: 40, pattern: ['DAY', 'DAY', 'DAY', 'DAY', 'DAY', 'OFF', 'OFF'] },
];

export default function ShiftManagementPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [workers, setWorkers] = useState<WorkerShift[]>(INITIAL_WORKERS);
  const [swapWorker, setSwapWorker] = useState<WorkerShift | null>(null);

  const daysOfWeek = [t('월'), t('화'), t('수'), t('목'), t('금'), t('토'), t('일')];

  const handleShiftSwap = () => {
    if (!swapWorker) return;
    setWorkers(prev => prev.map(w => w.id === swapWorker.id ? {
      ...w,
      pattern: [...w.pattern.slice(2), ...w.pattern.slice(0, 2)]
    } : w));
    toast.success(t(`[${swapWorker.name}] 사원의 주/야간 교대 순환 배치가 성공적으로 변경되었습니다.`));
    setSwapWorker(null);
  };

  return (
    <SubscriptionGuard moduleId="production">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href={`/${appUser?.company_code || 'ko'}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold">{t('작업조 교대근무 스케줄러')}</h1>
              <p className="text-xs text-neutral-400">{t('주간조, 야간조 로스터 및 교대근무 캘린더 배치')}</p>
            </div>
          </div>
          <span className="px-3 py-1 bg-blue-500/10 text-blue-500 font-bold text-xs rounded-full border border-blue-500/20">{t('3조 2교대 로스터')}</span>
        </header>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 space-y-4">
          <div className="grid grid-cols-7 text-center font-bold text-xs text-neutral-400 border-b border-neutral-100 dark:border-neutral-800 pb-2">
            {daysOfWeek.map((day, idx) => <span key={idx}>{day}</span>)}
          </div>

          <div className="space-y-4">
            {workers.map(worker => (
              <div key={worker.id} className="space-y-2 border-b border-neutral-100 dark:border-neutral-800/60 pb-3 last:border-none">
                <div className="flex justify-between items-center text-xs font-bold">
                  <div className="flex items-center gap-2">
                    <span className="text-neutral-800 dark:text-white">{worker.name} ({worker.team})</span>
                    <span className="px-2 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-[10px] text-neutral-400 rounded">{worker.weeklyHours}{t('시간/주')}</span>
                  </div>
                  <button onClick={() => setSwapWorker(worker)} className="text-blue-500 hover:underline text-[11px] flex items-center gap-1">
                    <RefreshCw className="w-3 h-3" />{t('교대 변경')}
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {worker.pattern.map((type, idx) => (
                    <div key={idx} className={`p-2 rounded-xl text-center text-[10px] font-bold border ${type === 'DAY' ? 'bg-blue-500/10 text-blue-500 border-blue-500/20' : type === 'NIGHT' ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400 border-transparent'}`}>
                      {type === 'DAY' ? t('주간') : type === 'NIGHT' ? t('야간') : t('휴무')}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {swapWorker && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 text-xs">
              <h3 className="font-bold text-sm">{swapWorker.name} ({swapWorker.team}) - {t('교대 배치 순환')}</h3>
              <p className="text-neutral-400">{t('주간조 ➔ 야간조 로스터 순환을 적용하시겠습니까?')}</p>
              <div className="flex gap-2 pt-2">
                <button onClick={handleShiftSwap} className="flex-1 py-3 bg-blue-600 hover:bg-blue-500 font-bold rounded-xl">{t('순환 적용')}</button>
                <button onClick={() => setSwapWorker(null)} className="flex-1 py-3 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold rounded-xl">{t('취소')}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
