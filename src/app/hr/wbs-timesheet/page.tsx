'use client';

import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Timer, DollarSign, LocateFixed, Plus } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";
import { useWbsTimesheet } from '@/hooks/useWbsTimesheet';
import WbsTaskModal from '@/components/hr/WbsTaskModal';

export default function WbsTimesheetPage() {
  const { t, formatCurrency } = useLanguage();
  const {
    tasks,
    loading,
    activeTaskId,
    clockInLocation,
    isModalOpen,
    setIsModalOpen,
    newTitle,
    setNewTitle,
    newProject,
    setNewProject,
    isSubmitting,
    moveTask,
    handleCreateTask,
    handleClockIn,
    totalSeconds,
    totalLaborCost,
    HOURLY_RATE
  } = useWbsTimesheet();

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <SubscriptionGuard moduleId="hr">
      <div className="p-8 max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link href="/hr" className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition">
              <ArrowLeft className="w-6 h-6 text-neutral-500" />
            </Link>
            <div>
              <h1 className="text-3xl font-black text-neutral-900 dark:text-white">{t('WBS 실공수(Man-Hour) 연동망')}</h1>
              <p className="text-sm text-neutral-500 mt-1">{t('마찰 제로(Frictionless) 타임시트 및 Point-in-time 근태 태깅')}</p>
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            <button onClick={() => setIsModalOpen(true)} className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs shadow transition">
              <Plus className="w-4 h-4" />{t('WBS 업무 생성')}
            </button>
            <button onClick={handleClockIn} className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs shadow-md transition ${clockInLocation ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}>
              <LocateFixed className="w-4 h-4" />{clockInLocation ? t('출근 태깅 완료') : t('수동 탭(Tap) 출근 태깅')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 rounded-xl"><Timer className="w-6 h-6" /></div>
              <div><p className="text-xs text-neutral-400 font-bold">{t('총 투입 실공수')}</p><h3 className="text-2xl font-black text-neutral-900 dark:text-white font-mono mt-0.5">{formatTime(totalSeconds)}</h3></div>
            </div>
          </div>
          <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 rounded-xl"><DollarSign className="w-6 h-6" /></div>
              <div><p className="text-xs text-neutral-400 font-bold">{t('산정 인건비 금액')}</p><h3 className="text-2xl font-black text-emerald-600 font-mono mt-0.5">{formatCurrency ? formatCurrency(Math.round(totalLaborCost)) : `₩${Math.round(totalLaborCost).toLocaleString()}`}</h3></div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {(['TODO', 'IN_PROGRESS', 'DONE'] as const).map(status => {
            const statusTasks = tasks.filter(tItem => tItem.status === status);
            const title = status === 'TODO' ? t('할 일 (TODO)') : status === 'IN_PROGRESS' ? t('진행 중 (IN_PROGRESS)') : t('완료 (DONE)');
            
            return (
              <div key={status} className="bg-neutral-50 dark:bg-neutral-900 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 flex flex-col space-y-3 min-h-[300px]">
                <div className="flex justify-between items-center px-2 py-1">
                  <h3 className="font-extrabold text-sm text-neutral-900 dark:text-white">{title}</h3>
                  <span className="bg-neutral-200 dark:bg-neutral-800 px-2 py-0.5 rounded-full text-xs font-bold font-mono">{statusTasks.length}</span>
                </div>

                {loading ? (
                  <div className="h-24 bg-neutral-200 dark:bg-neutral-800 rounded-xl animate-pulse" />
                ) : statusTasks.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center p-4 border border-dashed border-neutral-300 dark:border-neutral-800 rounded-xl"><p className="text-xs text-neutral-400 italic">{t('업무가 없습니다.')}</p></div>
                ) : (
                  statusTasks.map(task => (
                    <div key={task.id} className={`p-4 bg-white dark:bg-neutral-950 border rounded-xl shadow-sm space-y-3 ${task.id === activeTaskId ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-neutral-200 dark:border-neutral-800'}`}>
                      <div className="flex justify-between items-start">
                        <span className="text-[10px] font-bold px-2 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 rounded">{task.project}</span>
                        <div className="flex items-center gap-1">
                          {status !== 'TODO' && <button onClick={() => moveTask(task.id, status === 'DONE' ? 'IN_PROGRESS' : 'TODO')} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded text-neutral-400 text-xs font-bold">←</button>}
                          {status !== 'DONE' && <button onClick={() => moveTask(task.id, status === 'TODO' ? 'IN_PROGRESS' : 'DONE')} className="p-1 hover:bg-blue-50 text-blue-500 rounded text-xs font-bold">→</button>}
                        </div>
                      </div>
                      <h4 className="font-bold text-sm text-neutral-900 dark:text-white">{task.title}</h4>
                      <div className="flex justify-between items-center pt-2 border-t border-neutral-100 dark:border-neutral-900 text-xs">
                        <span className="font-mono font-bold text-neutral-600 dark:text-neutral-400 flex items-center gap-1"><Timer className="w-3.5 h-3.5" />{formatTime(task.elapsedSeconds)}</span>
                        <span className="font-mono text-neutral-400">{formatCurrency ? formatCurrency(Math.round((task.elapsedSeconds / 3600) * HOURLY_RATE)) : `₩${Math.round((task.elapsedSeconds / 3600) * HOURLY_RATE).toLocaleString()}`}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      </div>

      <WbsTaskModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleCreateTask}
        newTitle={newTitle}
        setNewTitle={setNewTitle}
        newProject={newProject}
        setNewProject={setNewProject}
        isSubmitting={isSubmitting}
      />
    </SubscriptionGuard>
  );
}
