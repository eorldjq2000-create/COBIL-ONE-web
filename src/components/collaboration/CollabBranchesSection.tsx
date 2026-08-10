"use client"

import React from "react"
import { Building2, ChevronDown } from "lucide-react"

interface CollabBranchesSectionProps {
  t: (key: string) => string
  branches: any[]
  tasks: any[]
  expandedBranch: string | null
  setExpandedBranch: (id: string | null) => void
}

export function CollabBranchesSection({
  t,
  branches,
  tasks,
  expandedBranch,
  setExpandedBranch
}: CollabBranchesSectionProps) {
  return (
    <section id="collab-branches" className="w-full h-[100dvh] shrink-0 overflow-hidden" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
      <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-xl">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-neutral-900 dark:text-white">{t('전 지점 업무 현황')}</h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{t('지점별 진행 상황을 한눈에 확인하고, 눌러서 세부 업무를 열람하세요.')}</p>
          </div>
        </div>

        <div className="space-y-3">
          {branches
            .map(b => {
              const branchTasks = tasks.filter(tItem => tItem.branch_id === b.id);
              const today = new Date().toISOString().split("T")[0];
              const overdue = branchTasks.filter(tItem => tItem.status !== "COMPLETED" && tItem.dueDate < today).length;
              const done = branchTasks.filter(tItem => tItem.status === "COMPLETED").length;
              const inProgress = branchTasks.length - done - overdue;
              return { branch: b, branchTasks, overdue, done, inProgress, total: branchTasks.length };
            })
            .sort((a, b) => b.overdue - a.overdue || b.total - a.total)
            .map(({ branch, branchTasks, overdue, done, inProgress, total }) => {
              const isOpen = expandedBranch === branch.id;
              return (
                <div key={branch.id} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm transition-all">
                  <button
                    onClick={() => setExpandedBranch(isOpen ? null : branch.id)}
                    className="w-full p-5 flex items-center gap-4 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
                  >
                    <div className={`w-11 h-11 shrink-0 rounded-xl flex items-center justify-center font-black text-sm ${overdue > 0 ? "bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400" : "bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400"}`}>
                      {branch.name.slice(0, 1)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-neutral-900 dark:text-white">{branch.name}</span>
                        {overdue > 0 && (
                          <span className="px-1.5 py-0.5 bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 text-[10px] font-black rounded-md">
                            {t('연체')} {overdue}
                          </span>
                        )}
                      </div>
                      <div className="w-full h-2 mt-2 rounded-full overflow-hidden bg-neutral-100 dark:bg-neutral-800 flex">
                        {total === 0 ? null : (
                          <>
                            <div className="h-full bg-emerald-500 transition-all duration-500" style={{ width: `${(done / total) * 100}%` }} />
                            <div className="h-full bg-blue-500 transition-all duration-500" style={{ width: `${(inProgress / total) * 100}%` }} />
                            <div className="h-full bg-rose-500 transition-all duration-500" style={{ width: `${(overdue / total) * 100}%` }} />
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-1.5 text-[11px] font-semibold text-neutral-400">
                        <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />{t('완료')} {done}</span>
                        <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-blue-500" />{t('진행중')} {inProgress}</span>
                        <span>{total}{t('건')}</span>
                      </div>
                    </div>
                    <ChevronDown className={`w-4 h-4 text-neutral-400 shrink-0 transition-transform duration-300 ${isOpen ? "rotate-180" : ""}`} />
                  </button>

                  <div className={`grid transition-all duration-300 ease-out ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                    <div className="overflow-hidden">
                      <div className="px-5 pb-5 space-y-2 border-t border-neutral-100 dark:border-neutral-800 pt-3">
                        {branchTasks.length === 0 ? (
                          <p className="text-xs text-neutral-400 py-2">{t('등록된 업무가 없습니다.')}</p>
                        ) : (
                          branchTasks.map(tItem => {
                            const today = new Date().toISOString().split("T")[0];
                            const isLate = tItem.status !== "COMPLETED" && tItem.dueDate < today;
                            return (
                              <div key={tItem.id} className="flex items-center justify-between gap-3 p-3 bg-neutral-50 dark:bg-neutral-950 rounded-xl">
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-neutral-800 dark:text-neutral-200 truncate">{tItem.title}</p>
                                  <p className="text-[11px] text-neutral-400 mt-0.5">{tItem.assignee} · {tItem.dueDate}</p>
                                </div>
                                <span className={`shrink-0 px-2 py-1 rounded-full text-[10px] font-black ${
                                  tItem.status === "COMPLETED" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                                  : isLate ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                                  : "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                                }`}>
                                  {tItem.status === "COMPLETED" ? t('완료') : isLate ? t('연체') : t('진행중')}
                                </span>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
        </div>
        <div className="h-[200px] shrink-0 w-full" />
      </main>
    </section>
  )
}
