'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Clock, AlertTriangle, CheckCircle2, Plus } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';

interface WbsTask {
  id: string;
  taskName: string;
  projectName: string;
  projectBudget: number; // 동적 프로젝트 총 예산
  workerName: string;
  hoursWorked: number;
  unitRate: number;
  status: 'PENDING' | 'APPROVED';
}

const INITIAL_TASKS: WbsTask[] = [
  { id: 'WBS-01', taskName: '프론트엔드 UI 컴포넌트 구축', projectName: '코빌원 ERP 3차', projectBudget: 50000000, workerName: '김철수', hoursWorked: 16, unitRate: 50000, status: 'APPROVED' },
  { id: 'WBS-02', taskName: 'MES 생산 공정 모듈 설계', projectName: '코빌원 ERP 3차', projectBudget: 50000000, workerName: '이영희', hoursWorked: 8, unitRate: 50000, status: 'PENDING' },
];

export default function WbsTimesheetContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [tasks, setTasks] = useState<WbsTask[]>(INITIAL_TASKS);
  const [showModal, setShowModal] = useState(false);
  const [taskNameInput, setTaskNameInput] = useState('');
  const [hoursInput, setHoursInput] = useState('8');

  // 누적 노무비 산출
  const totalLaborCost = tasks.reduce((sum, tk) => {
    const baseH = Math.min(8, tk.hoursWorked);
    const overH = Math.max(0, tk.hoursWorked - 8);
    return sum + (baseH + overH * 1.5) * tk.unitRate;
  }, 0);

  const activeBudget = tasks[0]?.projectBudget || 50000000;
  const costPct = Math.min(100, Math.round((totalLaborCost / activeBudget) * 100));

  const handleCreateTimesheet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskNameInput.trim()) return toast.error(t('과제명을 입력하세요.'));

    const hrs = Number(hoursInput) || 8;
    const newTask: WbsTask = {
      id: `WBS-${Date.now().toString().slice(-4)}`,
      taskName: taskNameInput,
      projectName: '코빌원 ERP 3차',
      projectBudget: 50000000,
      workerName: appUser?.user_name || '개발자',
      hoursWorked: hrs,
      unitRate: 50000,
      status: 'PENDING'
    };

    setTasks(prev => [newTask, ...prev]);
    toast.success(t(`[${taskNameInput}] 공수 ${hrs}시간이 등록되었습니다.`));
    setShowModal(false);
    setTaskNameInput('');
  };

  return (
    <SubscriptionGuard moduleId="hr">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold">{t('프로젝트 WBS 타임시트 & 노무비 예산 소진율')}</h1>
              <p className="text-xs text-neutral-400">{t('동적 프로젝트 예산 대비 노무 원가 소진율(%) 시각화')}</p>
            </div>
          </div>
          <button onClick={() => setShowModal(true)} className="px-4 py-2 bg-blue-600 text-white font-bold text-xs rounded-xl flex items-center gap-1">
            <Plus className="w-4 h-4" />{t('공수 작성')}
          </button>
        </header>

        <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-2">
          <div className="flex justify-between items-center text-xs font-bold">
            <span className="text-neutral-400">{t('프로젝트 노무 예산 소진 현황')} ({formatCurrency(totalLaborCost)} / {formatCurrency(activeBudget)})</span>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] ${costPct >= 80 ? 'bg-red-500/10 text-red-500 border border-red-500/20' : 'bg-emerald-500/10 text-emerald-500'}`}>
              {costPct >= 80 ? t('예산 임계 주의') : t('예산 양호')} ({costPct}%)
            </span>
          </div>
          <div className="w-full h-3 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
            <div className={`h-full transition-all duration-500 ${costPct >= 80 ? 'bg-gradient-to-r from-amber-500 to-red-600' : 'bg-gradient-to-r from-blue-500 to-emerald-500'}`} style={{ width: `${costPct}%` }} />
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
          {tasks.map(tk => {
            const baseH = Math.min(8, tk.hoursWorked);
            const overH = Math.max(0, tk.hoursWorked - 8);
            const md = ((baseH + overH * 1.5) / 8).toFixed(2);
            const laborCost = (baseH + overH * 1.5) * tk.unitRate;

            return (
              <div key={tk.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="font-bold flex items-center gap-2">
                    <span className="px-2 py-0.5 bg-blue-500/10 text-blue-500 rounded text-[10px]">{tk.projectName}</span>
                    {tk.taskName} ({tk.workerName})
                  </div>
                  <div className="text-[11px] text-neutral-400 mt-1">
                    {tk.id} | {t('투입시간')}: {tk.hoursWorked}{t('시간')} <span className="text-blue-500 font-bold">({md} MD)</span> | {t('노무 원가')}: {formatCurrency(laborCost)}
                  </div>
                </div>

                <div>
                  {tk.status === 'APPROVED' ? (
                    <span className="px-3 py-1 bg-emerald-500/10 text-emerald-500 font-bold rounded-lg flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />{t('승인 완료')}</span>
                  ) : (
                    <button onClick={() => { setTasks(prev => prev.map(t => t.id === tk.id ? { ...t, status: 'APPROVED' } : t)); toast.success('공수 승인 완료'); }} className="px-3 py-1.5 bg-amber-500/10 text-amber-500 border border-amber-500/30 font-bold rounded-lg">{t('공수 승인')}</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {showModal && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={handleCreateTimesheet} className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 text-xs shadow-2xl">
              <h3 className="font-bold text-sm">{t('WBS 일자별 공수 작성')}</h3>
              <div>
                <label htmlFor="page-input-1" className="text-neutral-400 block mb-1">{t('과제명')}</label>
                <input id="page-input-1" type="text" value={taskNameInput} onChange={e => setTaskNameInput(e.target.value)} placeholder={t('예: API 백엔드 모듈 개발')} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl outline-none text-white font-bold" required />
              </div>
              <div>
                <label htmlFor="page-input-2" className="text-neutral-400 block mb-1">{t('투입 시간 (시간)')}</label>
                <input id="page-input-2" type="number" value={hoursInput} onChange={e => setHoursInput(e.target.value)} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl outline-none text-white font-bold" required />
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="flex-1 py-3 bg-neutral-800 text-neutral-300 font-bold rounded-xl">{t('취소')}</button>
                <button type="submit" className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl">{t('공수 제출')}</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
