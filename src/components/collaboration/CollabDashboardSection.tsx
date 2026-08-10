"use client"

import React from "react"
import { Building2, Clock, CheckCircle2, AlertTriangle, Users, TrendingUp, Calendar as CalendarIcon, ArrowRight } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { useRouter } from "next/navigation"

interface CollabDashboardSectionProps {
  t: (key: string) => string
  activeUsers: any[]
  otherEditors: any[]
  inProgressTasks: any[]
  completedTasks: any[]
  overdueTasks: any[]
  tasks: any[]
  completionRate: number
  assigneeRankings: any[]
  upcomingEvents: any[]
  activities: any[]
  formatRelativeTime: (val: any) => string
}

export function CollabDashboardSection({
  t,
  activeUsers,
  otherEditors,
  inProgressTasks,
  completedTasks,
  overdueTasks,
  tasks,
  completionRate,
  assigneeRankings,
  upcomingEvents,
  activities,
  formatRelativeTime
}: CollabDashboardSectionProps) {
  const router = useRouter()

  return (
    <section id="collab-dashboard" className="w-full h-[100dvh] shrink-0 overflow-hidden" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
      <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 rounded-xl">
              <Building2 className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-neutral-900 dark:text-white">{t('팀 협업 대시보드')}</h1>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">{t('전사 팀별 Task 업무 진행률, 협업 문서 및 공유 공지사항 통합 모니터링')}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-neutral-50 dark:bg-neutral-800/60 px-3.5 py-2 rounded-xl border border-neutral-200/80 dark:border-neutral-700">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
            <span className="text-xs font-bold text-neutral-600 dark:text-neutral-300">
              {t('동시 접속 검토 중')}: {activeUsers.length}{t('명')}
            </span>
            {otherEditors.length > 0 && (
              <div className="flex items-center -space-x-1.5 ml-1">
                {otherEditors.slice(0, 3).map((u) => (
                  <div key={u.uid} title={u.userName} className="w-6 h-6 rounded-full bg-indigo-600 text-white font-bold text-[10px] flex items-center justify-center border-2 border-white dark:border-neutral-900 shadow-sm">
                    {u.userName?.slice(0, 1) || 'U'}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-3.5">
              <div className="p-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 rounded-xl">
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-neutral-400 font-bold">{t('진행 중인 Task')}</p>
                <h3 className="text-2xl font-black text-neutral-900 dark:text-white mt-0.5">{inProgressTasks.length}{t('건')}</h3>
              </div>
            </div>
            <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
              <svg className="w-12 h-12 -rotate-90 transform" viewBox="0 0 36 36">
                <path className="text-neutral-100 dark:text-neutral-800 stroke-current" strokeWidth="3.5" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                <path className="text-blue-500 stroke-current transition-all duration-700 ease-out" strokeDasharray={`${completionRate}, 100`} strokeLinecap="round" strokeWidth="3.5" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
              </svg>
              <span className="absolute text-[10px] font-black text-neutral-700 dark:text-neutral-300">{completionRate}%</span>
            </div>
          </div>

          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center gap-3.5">
            <div className="p-3 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 rounded-xl">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-neutral-400 font-bold">{t('완료된 업무')}</p>
              <h3 className="text-2xl font-black text-neutral-900 dark:text-white mt-0.5">{completedTasks.length}{t('건')}</h3>
            </div>
          </div>

          <div className={`bg-white dark:bg-neutral-900 border p-5 rounded-2xl shadow-sm flex items-center gap-3.5 ${overdueTasks.length > 0 ? "border-rose-300 dark:border-rose-900/50" : "border-neutral-200 dark:border-neutral-800"}`}>
            <div className={`p-3 rounded-xl ${overdueTasks.length > 0 ? "bg-rose-50 dark:bg-rose-950 text-rose-600" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-400"}`}>
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-neutral-400 font-bold">{t('마감 연체')}</p>
              <h3 className={`text-2xl font-black mt-0.5 ${overdueTasks.length > 0 ? "text-rose-600 dark:text-rose-400" : "text-neutral-900 dark:text-white"}`}>{overdueTasks.length}{t('건')}</h3>
            </div>
          </div>

          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center gap-3.5">
            <div className="p-3 bg-purple-50 dark:bg-purple-900/30 text-purple-600 rounded-xl">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-neutral-400 font-bold">{t('전체 담당자 수')}</p>
              <h3 className="text-2xl font-black text-neutral-900 dark:text-white mt-0.5">{assigneeRankings.length}{t('명')}</h3>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-blue-500" />
                {t('담당자별 Task 업무 부하도 Top 5')}
              </h3>
              <span className="text-xs text-neutral-400">{t('전체')} {tasks.length}{t('건 중')}</span>
            </div>
            <div className="space-y-3">
              {assigneeRankings.map((rank, idx) => {
                const percent = tasks.length > 0 ? Math.round((rank.total / tasks.length) * 100) : 0;
                return (
                  <div key={idx} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-neutral-800 dark:text-neutral-200">{rank.name}</span>
                      <div className="flex items-center gap-2">
                        {rank.overdue > 0 && <span className="text-rose-500 font-bold">{t('연체')} {rank.overdue}{t('건')}</span>}
                        <span className="text-neutral-400">{rank.completed}/{rank.total}{t('건')} ({percent}%)</span>
                      </div>
                    </div>
                    <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-2.5 rounded-full overflow-hidden flex">
                      <div className="bg-emerald-500 h-full transition-all duration-500" style={{ width: `${tasks.length > 0 ? (rank.completed / tasks.length) * 100 : 0}%` }} title={t('완료')} />
                      <div className="bg-blue-500 h-full transition-all duration-500" style={{ width: `${tasks.length > 0 ? ((rank.total - rank.completed - rank.overdue) / tasks.length) * 100 : 0}%` }} title={t('진행 중')} />
                      <div className="bg-rose-500 h-full transition-all duration-500" style={{ width: `${tasks.length > 0 ? (rank.overdue / tasks.length) * 100 : 0}%` }} title={t('연체')} />
                    </div>
                  </div>
                );
              })}
              {assigneeRankings.length === 0 && (
                <p className="text-xs text-neutral-400 italic text-center py-6">{t('할당된 Task 담당자가 없습니다.')}</p>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
              <h3 className="font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <CalendarIcon className="w-5 h-5 text-purple-500" />
                {t('다카오 7일간 전사 캘린더 일정')}
              </h3>
            </div>
            <div className="space-y-2.5">
              {upcomingEvents.map((evt) => (
                <div key={evt.id} className="p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-100 dark:border-neutral-800 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-neutral-800 dark:text-neutral-200 truncate max-w-[170px]">{evt.title}</span>
                    <span className="font-mono text-purple-600 dark:text-purple-400 font-bold">{evt.date}</span>
                  </div>
                  {evt.description && <p className="text-neutral-500 truncate">{evt.description}</p>}
                </div>
              ))}
              {upcomingEvents.length === 0 && (
                <p className="text-xs text-neutral-400 italic text-center py-6">{t('다가오는 7일간의 전사 일정이 없습니다.')}</p>
              )}
            </div>
          </div>
        </div>
      </main>
    </section>
  )
}
