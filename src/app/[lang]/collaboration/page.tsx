"use client";

import React, { Suspense } from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useLanguage } from "@/contexts/LanguageContext";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import Footer from "@/components/Footer";
import { 
  Building2, Users, CheckCircle2, Clock, FileText, 
  Calendar as CalendarIcon, UserCheck, Bell, Plus
} from "lucide-react";
import { useSearchParams, useRouter } from "next/navigation";
import { useCollaborationTasks } from "@/hooks/useCollaborationTasks";
import TaskModal from "@/components/collaboration/TaskModal";
import CompanyCalendar from "@/components/collaboration/CompanyCalendar";

function CollaborationContent() {
  const router = useRouter();
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const tabParam = searchParams?.get("tab") || "dashboard";
  const initialId = `collab-${tabParam}`;

  const {
    tasks,
    loadingTasks,
    branches,
    newBranchId,
    setNewBranchId,
    isTaskModalOpen,
    setIsTaskModalOpen,
    newTitle,
    setNewTitle,
    newAssignee,
    setNewAssignee,
    newDueDate,
    setNewDueDate,
    isSubmitting,
    handleCreateTask,
    handleToggleTaskStatus,
  } = useCollaborationTasks();

  const handleSnapChange = (id: string) => {
    const route = id.replace("collab-", "");
    const newUrl = route === "dashboard" ? "/collaboration" : `/collaboration?tab=${route}`;
    if (window.location.pathname + window.location.search !== newUrl) {
      router.replace(newUrl, { scroll: false });
    }
  };

  return (
    <>
      <SnapScrollContainer 
        initialId={initialId} 
        onSnapChange={handleSnapChange}
        className={isTaskModalOpen ? "!snap-none" : ""}
      >
        {/* Frame 1: 팀 협업 대시보드 */}
        <section id="collab-dashboard" className="w-full h-[100dvh] shrink-0 overflow-hidden" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
          <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 rounded-xl">
                  <Building2 className="w-7 h-7" />
                </div>
                <div>
                  <h1 className="text-2xl font-black text-neutral-900 dark:text-white">{t('팀 협업 대시보드')}</h1>
                  <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">{t('전사 팀별 Task 업무 진행률, 협업 문서 및 공유 공지사항 통합 모니터링')}</p>
                </div>
              </div>
              <button onClick={() => setIsTaskModalOpen(true)} className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm transition">
                <Plus className="w-4 h-4" />{t('신규 Task 등록')}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center gap-4">
                <div className="p-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 rounded-xl"><Clock className="w-6 h-6" /></div>
                <div>
                  <p className="text-xs text-neutral-400 font-bold">{t('진행 중인 Task')}</p>
                  <h3 className="text-xl font-black text-neutral-900 dark:text-white mt-0.5">{tasks.filter(tItem => tItem.status === "IN_PROGRESS").length}{t('건')}</h3>
                </div>
              </div>
              <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center gap-4">
                <div className="p-3 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 rounded-xl"><CheckCircle2 className="w-6 h-6" /></div>
                <div>
                  <p className="text-xs text-neutral-400 font-bold">{t('완료된 업무')}</p>
                  <h3 className="text-xl font-black text-neutral-900 dark:text-white mt-0.5">{tasks.filter(tItem => tItem.status === "COMPLETED").length}{t('건')}</h3>
                </div>
              </div>
              <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center gap-4">
                <div className="p-3 bg-purple-50 dark:bg-purple-900/30 text-purple-600 rounded-xl"><CalendarIcon className="w-6 h-6" /></div>
                <div>
                  <p className="text-xs text-neutral-400 font-bold">{t('회사 달력 일정')}</p>
                  <h3 className="text-xl font-black text-neutral-900 dark:text-white mt-0.5">{t('전사 일정 공유')}</h3>
                </div>
              </div>
            </div>
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>

        {/* Frame 2: 팀 Task 업무 목록 */}
        <section id="collab-tasks" className="w-full h-[100dvh] shrink-0 overflow-hidden" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
          <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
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
                  {tasks.map(tItem => (
                    <div key={tItem.id} className="p-4 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h4 className="font-bold text-sm text-neutral-900 dark:text-white">{tItem.title}</h4>
                        <div className="text-xs text-neutral-400 mt-1 flex flex-wrap items-center gap-4">
                          <span className="flex items-center gap-1"><UserCheck className="w-3.5 h-3.5 text-neutral-400" />{t('담당')}: {tItem.assignee}</span>
                          <span className="flex items-center gap-1"><CalendarIcon className="w-3.5 h-3.5 text-neutral-400" />{t('마감일')}: {tItem.dueDate}</span>
                        </div>
                      </div>
                      <button onClick={() => handleToggleTaskStatus(tItem.id, tItem.status)} className={`px-3 py-1.5 rounded-full text-xs font-black self-start sm:self-center transition ${tItem.status === "COMPLETED" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"}`}>
                        {tItem.status === "COMPLETED" ? t('완료') : t('진행중')}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>

        {/* Frame 3: 전 지점 업무 현황판 */}
        <section id="collab-branches" className="w-full h-[100dvh] shrink-0 overflow-hidden" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
          <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm space-y-4">
              <h3 className="font-extrabold text-base text-neutral-900 dark:text-white flex items-center gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-4">
                <Building2 className="w-5 h-5 text-indigo-500" />{t('전 지점 업무 현황')}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {branches.map(b => {
                  const branchTasks = tasks.filter(tItem => tItem.branch_id === b.id);
                  const done = branchTasks.filter(tItem => tItem.status === "COMPLETED").length;
                  const percent = branchTasks.length ? Math.round((done / branchTasks.length) * 100) : 0;
                  return (
                    <div key={b.id} className="p-4 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-neutral-900 dark:text-white">{b.name}</span>
                        <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{done}/{branchTasks.length} {t('완료')} ({percent}%)</span>
                      </div>
                      <div className="w-full h-2.5 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500 transition-all duration-300" style={{ width: `${percent}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>

        {/* Frame 4: 회사 공용 캘린더 */}
        <section id="collab-calendar" className="w-full h-[100dvh] shrink-0 overflow-hidden" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
          <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8">
            <CompanyCalendar />
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>

        <section id="collab-footer" className="w-full shrink-0 bg-gray-900" style={{ scrollSnapAlign: "end" }}>
          <Footer />
        </section>
      </SnapScrollContainer>

      <TaskModal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        onSubmit={handleCreateTask}
        newTitle={newTitle}
        setNewTitle={setNewTitle}
        newAssignee={newAssignee}
        setNewAssignee={setNewAssignee}
        newDueDate={newDueDate}
        setNewDueDate={setNewDueDate}
        newBranchId={newBranchId}
        setNewBranchId={setNewBranchId}
        branches={branches}
        isSubmitting={isSubmitting}
      />
    </>
  );
}

export default function CollaborationPage() {
  const { t } = useLanguage();
  return (
    <SubscriptionGuard moduleId="core">
      <Suspense fallback={<div className="p-8 text-center text-gray-400">{t('로딩 중...')}</div>}>
        <CollaborationContent />
      </Suspense>
    </SubscriptionGuard>
  );
}
