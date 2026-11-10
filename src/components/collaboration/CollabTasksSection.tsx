"use client"

import React from "react"
import { Users, Plus, UserCheck, Calendar as CalendarIcon } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"

interface CollabTasksSectionProps {
  t: (key: string) => string
  loadingTasks: boolean
  tasks: any[]
  highlightedTaskId: string | null
  setIsTaskModalOpen: (v: boolean) => void
  handleToggleTaskStatus: (id: string, currentStatus: string) => void
}

export function CollabTasksSection({
  t,
  loadingTasks,
  tasks,
  highlightedTaskId,
  setIsTaskModalOpen,
  handleToggleTaskStatus
}: CollabTasksSectionProps) {
  return (
    <section id="collab-tasks" className="w-full shrink-0">
      <main className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-4">
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-blue-500" />{t('전사 팀별 Task 진행 목록')}
            </h3>
            <button onClick={() => setIsTaskModalOpen(true)} className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 font-bold text-xs rounded-lg hover:bg-blue-100 transition">
              <Plus className="w-4 h-4" />{t('Task 추가')}
            </button>
          </div>

          {loadingTasks ? (
            <div className="space-y-3 py-4"><div className="h-16 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" /></div>
          ) : tasks.length === 0 ? (
            <div className="p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 space-y-3">
              <Users className="w-10 h-10 text-neutral-400 mx-auto" />
              <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('등록된 팀 Task 업무가 없습니다.')}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {tasks.map(tItem => {
                const isFocused = highlightedTaskId === tItem.id;
                return (
                  <div 
                    key={tItem.id} 
                    id={`task-card-${tItem.id}`}
                    className={`p-4 bg-neutral-50 dark:bg-neutral-950 border rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all duration-500 ${
                      isFocused 
                        ? "border-blue-500 ring-4 ring-blue-500/30 shadow-lg bg-blue-50/50 dark:bg-blue-950/40" 
                        : "border-neutral-200 dark:border-neutral-800"
                    }`}
                  >
                    <div>
                      <h4 className="font-bold text-sm text-neutral-900 dark:text-white flex items-center gap-2">
                        {tItem.title}
                        {isFocused && <span className="px-2 py-0.5 bg-blue-600 text-white text-[10px] font-black rounded-md animate-pulse">{t('선택됨')}</span>}
                      </h4>
                      <div className="text-xs text-neutral-400 mt-1 flex flex-wrap items-center gap-4">
                        <span className="flex items-center gap-1"><UserCheck className="w-3.5 h-3.5 text-neutral-400" />{t('담당')}: {tItem.assignee}</span>
                        <span className="flex items-center gap-1"><CalendarIcon className="w-3.5 h-3.5 text-neutral-400" />{t('마감일')}: {tItem.dueDate ?? t('미지정')}</span>
                      </div>
                    </div>
                    <button
                      disabled={tItem.status === 'DONE' || tItem.status === 'COMPLETED' || tItem.status === 'CANCELLED'}
                      onClick={() => handleToggleTaskStatus(tItem.id, tItem.status)}
                      className={`px-3 py-1.5 rounded-full text-xs font-black self-start sm:self-center transition ${
                        tItem.status === 'DONE' || tItem.status === 'COMPLETED'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 disabled:opacity-75'
                          : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 hover:bg-blue-200'
                      }`}
                    >
                      {tItem.status === 'DONE' || tItem.status === 'COMPLETED'
                        ? t('완료')
                        : t('완료 처리')}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </section>
  )
}
