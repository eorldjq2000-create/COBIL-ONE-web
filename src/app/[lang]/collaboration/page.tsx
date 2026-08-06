"use client";

import React, { Suspense } from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useLanguage } from "@/contexts/LanguageContext";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import Footer from "@/components/Footer";
import { 
  Building2, Users, CheckCircle2, Clock, FileText, 
  Calendar as CalendarIcon, UserCheck, Bell, Plus, ChevronDown,
  AlertTriangle, ArrowRight, TrendingUp, ChevronRight, Activity
} from "lucide-react";
import { useSearchParams, useRouter } from "next/navigation";
import { useCollaborationTasks } from "@/hooks/useCollaborationTasks";
import { useCompanyEvents } from "@/hooks/useCompanyEvents";
import { useCollaborationActivity, ActivityItem } from "@/hooks/useCollaborationActivity";
import TaskModal from "@/components/collaboration/TaskModal";
import CompanyCalendar from "@/components/collaboration/CompanyCalendar";

function CollaborationContent() {
  const router = useRouter();
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const tabParam = searchParams?.get("tab") || "dashboard";
  const focusParam = searchParams?.get("focus");
  const initialId = `collab-${tabParam}`;
  const [expandedBranch, setExpandedBranch] = React.useState<string | null>(null);
  const [highlightedTaskId, setHighlightedTaskId] = React.useState<string | null>(null);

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

  const { events, loadingEvents } = useCompanyEvents();
  const { activities, loadingActivities } = useCollaborationActivity();

  // Relative time helper
  const formatRelativeTime = (timestamp: any) => {
    if (!timestamp) return t("방금 전");
    let dateObj: Date;
    if (typeof timestamp === "string") {
      dateObj = new Date(timestamp);
    } else if (timestamp?.toDate) {
      dateObj = timestamp.toDate();
    } else if (timestamp?.seconds) {
      dateObj = new Date(timestamp.seconds * 1000);
    } else {
      dateObj = new Date(timestamp);
    }
    if (isNaN(dateObj.getTime())) return t("방금 전");

    const now = new Date();
    const diffMs = now.getTime() - dateObj.getTime();
    const diffMin = Math.floor(diffMs / (1000 * 60));
    const diffHour = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDay = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMin < 1) return t("방금 전");
    if (diffMin < 60) return `${diffMin}${t("분 전")}`;
    if (diffHour < 24) return `${diffHour}${t("시간 전")}`;
    return `${diffDay}${t("일 전")}`;
  };

  // Focus parameter handling for deep-link highlighting & inner card scroll
  React.useEffect(() => {
    if (focusParam) {
      setHighlightedTaskId(focusParam);

      // SnapScrollContainer 애니메이션(smooth scroll) 이후 카드 중앙 정렬 실행
      const scrollTimer = setTimeout(() => {
        const targetCard = document.getElementById(`task-card-${focusParam}`);
        if (targetCard) {
          targetCard.scrollIntoView({ block: "center", behavior: "smooth" });
        }
      }, 400);

      const clearTimer = setTimeout(() => setHighlightedTaskId(null), 2500);
      return () => {
        clearTimeout(scrollTimer);
        clearTimeout(clearTimer);
      };
    }
  }, [focusParam]);

  const handleSnapChange = (id: string) => {
    const route = id.replace("collab-", "");
    const currentTab = searchParams?.get("tab") || "dashboard";
    if (route !== currentTab) {
      const newUrl = route === "dashboard" ? "/collaboration" : `/collaboration?tab=${route}`;
      router.replace(newUrl, { scroll: false });
    }
  };

  const navigateToTask = (taskId: string) => {
    router.replace(`/collaboration?tab=tasks&focus=${taskId}`, { scroll: false });
  };

  const navigateToCalendar = () => {
    router.replace('/collaboration?tab=calendar', { scroll: false });
  };

  // KPI Calculations
  const todayStr = new Date().toISOString().split("T")[0];
  const inProgressTasks = tasks.filter(tItem => tItem.status === "IN_PROGRESS");
  const completedTasks = tasks.filter(tItem => tItem.status === "COMPLETED");
  const overdueTasks = tasks.filter(tItem => tItem.status !== "COMPLETED" && tItem.dueDate < todayStr);
  const completionRate = tasks.length > 0 ? Math.round((completedTasks.length / tasks.length) * 100) : 0;

  // Widget B: Upcoming Deadlines Top 5 (non-completed, sorted by dueDate asc)
  const upcomingTasks = [...tasks]
    .filter(tItem => tItem.status !== "COMPLETED")
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 5);

  // Widget C: Assignee Workload Ranking Top 5
  const assigneeMap: Record<string, { assignee: string; inProgress: number; done: number; overdue: number; total: number }> = {};
  tasks.forEach(tItem => {
    const name = tItem.assignee || t('미지정');
    if (!assigneeMap[name]) {
      assigneeMap[name] = { assignee: name, inProgress: 0, done: 0, overdue: 0, total: 0 };
    }
    assigneeMap[name].total += 1;
    if (tItem.status === "COMPLETED") {
      assigneeMap[name].done += 1;
    } else if (tItem.dueDate < todayStr) {
      assigneeMap[name].overdue += 1;
    } else {
      assigneeMap[name].inProgress += 1;
    }
  });
  const assigneeRankings = Object.values(assigneeMap)
    .sort((a, b) => b.total - a.total || b.overdue - a.overdue)
    .slice(0, 5);

  // Widget D: Upcoming 7 Days Company Events Top 4
  const nextWeekDate = new Date();
  nextWeekDate.setDate(nextWeekDate.getDate() + 7);
  const nextWeekStr = nextWeekDate.toISOString().split("T")[0];
  const upcomingEvents = events
    .filter(e => e.date >= todayStr && e.date <= nextWeekStr)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 4);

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
            {/* 상단 웰컴 헤더 */}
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

            {/* 위젯 A: 강화된 KPI 4카드 + 원형 완료율 게이지 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* 카드 1: 진행 중 */}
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
                {/* SVG 원형 progress 게이지 */}
                <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
                  <svg className="w-12 h-12 -rotate-90 transform" viewBox="0 0 36 36">
                    <path className="text-neutral-100 dark:text-neutral-800 stroke-current" strokeWidth="3.5" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                    <path className="text-blue-500 stroke-current transition-all duration-700 ease-out" strokeDasharray={`${completionRate}, 100`} strokeLinecap="round" strokeWidth="3.5" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                  </svg>
                  <span className="absolute text-[10px] font-black text-neutral-700 dark:text-neutral-300">{completionRate}%</span>
                </div>
              </div>

              {/* 카드 2: 완료된 업무 */}
              <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center gap-3.5">
                <div className="p-3 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 rounded-xl">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-xs text-neutral-400 font-bold">{t('완료된 업무')}</p>
                  <h3 className="text-2xl font-black text-neutral-900 dark:text-white mt-0.5">{completedTasks.length}{t('건')}</h3>
                </div>
              </div>

              {/* 카드 3: 연체된 업무 */}
              <div className={`bg-white dark:bg-neutral-900 border p-5 rounded-2xl shadow-sm flex items-center gap-3.5 ${overdueTasks.length > 0 ? "border-rose-300 dark:border-rose-900/50" : "border-neutral-200 dark:border-neutral-800"}`}>
                <div className={`p-3 rounded-xl ${overdueTasks.length > 0 ? "bg-rose-50 dark:bg-rose-950 text-rose-600" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-400"}`}>
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-xs text-neutral-400 font-bold">{t('마감 연체')}</p>
                  <h3 className={`text-2xl font-black mt-0.5 ${overdueTasks.length > 0 ? "text-rose-600 dark:text-rose-400" : "text-neutral-900 dark:text-white"}`}>{overdueTasks.length}{t('건')}</h3>
                </div>
              </div>

              {/* 카드 4: 이번주 회사 일정 */}
              <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center gap-3.5 cursor-pointer hover:border-purple-300 transition" onClick={navigateToCalendar}>
                <div className="p-3 bg-purple-50 dark:bg-purple-900/30 text-purple-600 rounded-xl">
                  <CalendarIcon className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-xs text-neutral-400 font-bold">{t('이번주 회사 일정')}</p>
                  <h3 className="text-2xl font-black text-neutral-900 dark:text-white mt-0.5">{upcomingEvents.length}{t('건')}</h3>
                </div>
              </div>
            </div>

            {/* 위젯 B, C, D 그리드 레이아웃 */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* 위젯 B: 마감 임박 Top 5 */}
              <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm space-y-4 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
                    <h3 className="font-extrabold text-sm text-neutral-900 dark:text-white flex items-center gap-2">
                      <Clock className="w-4 h-4 text-amber-500" />{t('마감 임박 Task Top 5')}
                    </h3>
                    <span className="text-[11px] font-semibold text-neutral-400">{upcomingTasks.length}{t('건')}</span>
                  </div>
                  {loadingTasks ? (
                    <div className="space-y-2.5 py-3"><div className="h-12 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" /></div>
                  ) : upcomingTasks.length === 0 ? (
                    <div className="py-8 text-center text-xs text-neutral-400">{t('임박한 미완료 업무가 없습니다.')}</div>
                  ) : (
                    <div className="space-y-2 mt-3">
                      {upcomingTasks.map(tItem => {
                        const isLate = tItem.dueDate < todayStr;
                        return (
                          <div 
                            key={tItem.id} 
                            onClick={() => navigateToTask(tItem.id)}
                            className="p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-100 dark:border-neutral-800/80 rounded-xl flex items-center justify-between gap-3 hover:border-blue-300 dark:hover:border-blue-800 transition cursor-pointer group"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-neutral-800 dark:text-neutral-200 truncate group-hover:text-blue-600 transition-colors">{tItem.title}</p>
                              <p className="text-[11px] text-neutral-400 mt-0.5 truncate">{tItem.assignee} · {tItem.dueDate}</p>
                            </div>
                            <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-black ${isLate ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300" : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"}`}>
                              {isLate ? t('연체') : t('임박')}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <button onClick={() => router.replace('/collaboration?tab=tasks', { scroll: false })} className="w-full mt-2 py-2 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 text-neutral-600 dark:text-neutral-300 text-xs font-bold rounded-xl transition flex items-center justify-center gap-1">
                  {t('Task 목록 전체 보기')}<ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* 위젯 C: 담당자별 업무 부담 랭킹 */}
              <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm space-y-4 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
                    <h3 className="font-extrabold text-sm text-neutral-900 dark:text-white flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-indigo-500" />{t('담당자별 업무 부하 랭킹')}
                    </h3>
                    <span className="text-[11px] font-semibold text-neutral-400">{t('상위 5명')}</span>
                  </div>
                  {loadingTasks ? (
                    <div className="space-y-2.5 py-3"><div className="h-12 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" /></div>
                  ) : assigneeRankings.length === 0 ? (
                    <div className="py-8 text-center text-xs text-neutral-400">{t('등록된 담당자 업무 데이터가 없습니다.')}</div>
                  ) : (
                    <div className="space-y-3 mt-3">
                      {assigneeRankings.map((item, idx) => (
                        <div key={item.assignee} onClick={() => router.replace('/collaboration?tab=tasks', { scroll: false })} className="cursor-pointer group">
                          <div className="flex items-center justify-between text-xs font-bold text-neutral-800 dark:text-neutral-200 mb-1">
                            <span className="flex items-center gap-1.5 truncate">
                              <span className="w-4 h-4 rounded-full bg-neutral-100 dark:bg-neutral-800 text-[10px] text-neutral-500 flex items-center justify-center shrink-0">{idx + 1}</span>
                              <span className="truncate group-hover:text-blue-600 transition-colors">{item.assignee}</span>
                            </span>
                            <span className="text-[11px] text-neutral-400 font-semibold shrink-0">{item.total}{t('건')}</span>
                          </div>
                          {/* 3색 누적막대 스택 */}
                          <div className="w-full h-2 rounded-full overflow-hidden bg-neutral-100 dark:bg-neutral-800 flex">
                            <div className="h-full bg-emerald-500 transition-all duration-500" style={{ width: `${(item.done / item.total) * 100}%` }} title={`${t('완료')} ${item.done}`} />
                            <div className="h-full bg-blue-500 transition-all duration-500" style={{ width: `${(item.inProgress / item.total) * 100}%` }} title={`${t('진행중')} ${item.inProgress}`} />
                            <div className="h-full bg-rose-500 transition-all duration-500" style={{ width: `${(item.overdue / item.total) * 100}%` }} title={`${t('연체')} ${item.overdue}`} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-center gap-4 text-[10px] font-semibold text-neutral-400 pt-2">
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" />{t('완료')}</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" />{t('진행중')}</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" />{t('연체')}</span>
                </div>
              </div>

              {/* 위젯 D: 이번주 회사 일정 미리보기 */}
              <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm space-y-4 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
                    <h3 className="font-extrabold text-sm text-neutral-900 dark:text-white flex items-center gap-2">
                      <CalendarIcon className="w-4 h-4 text-purple-500" />{t('이번주 회사 일정 미리보기')}
                    </h3>
                    <span className="text-[11px] font-semibold text-neutral-400">{upcomingEvents.length}{t('건')}</span>
                  </div>
                  {loadingEvents ? (
                    <div className="space-y-2.5 py-3"><div className="h-12 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" /></div>
                  ) : upcomingEvents.length === 0 ? (
                    <div className="py-8 text-center text-xs text-neutral-400">{t('이번주 예정된 전사 일정이 없습니다.')}</div>
                  ) : (
                    <div className="space-y-2 mt-3">
                      {upcomingEvents.map(evt => (
                        <div 
                          key={evt.id} 
                          onClick={navigateToCalendar}
                          className="p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-100 dark:border-neutral-800/80 rounded-xl flex items-center justify-between gap-3 hover:border-purple-300 dark:hover:border-purple-800 transition cursor-pointer group"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-neutral-800 dark:text-neutral-200 truncate group-hover:text-purple-600 transition-colors">{evt.title}</p>
                            <p className="text-[11px] text-neutral-400 mt-0.5 truncate">{evt.date} {evt.end_date && evt.end_date !== evt.date ? `~ ${evt.end_date}` : ""}</p>
                          </div>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300 shrink-0">
                            {t('전사공통')}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <button onClick={navigateToCalendar} className="w-full mt-2 py-2 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 text-neutral-600 dark:text-neutral-300 text-xs font-bold rounded-xl transition flex items-center justify-center gap-1">
                  {t('캘린더 전체 보기')}<ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* 위젯 E: 최근 활동 피드 (Collaboration Activity Feed) */}
            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
                <h3 className="font-extrabold text-base text-neutral-900 dark:text-white flex items-center gap-2">
                  <Activity className="w-5 h-5 text-emerald-500" />{t('최근 팀 활동 타임라인')}
                </h3>
                <span className="text-xs font-bold text-neutral-400">{t('최신 8건 실시간')}</span>
              </div>

              {loadingActivities ? (
                <div className="space-y-3 py-3">
                  <div className="h-12 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
                  <div className="h-12 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
                </div>
              ) : activities.length === 0 ? (
                <div className="py-10 text-center text-xs font-bold text-neutral-400">
                  {t('최근 기록된 팀 활동 내역이 없습니다.')}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activities.map((act) => {
                    const isTaskCreated = act.type === "TASK_CREATED";
                    const isTaskCompleted = act.type === "TASK_COMPLETED";

                    return (
                      <div
                        key={act.id}
                        className="p-3.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-100 dark:border-neutral-800/80 rounded-xl flex items-center justify-between gap-3 hover:border-neutral-300 dark:hover:border-neutral-700 transition"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div
                            className={`p-2 rounded-xl shrink-0 ${
                              isTaskCreated
                                ? "bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400"
                                : isTaskCompleted
                                ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400"
                                : "bg-purple-50 dark:bg-purple-950 text-purple-600 dark:text-purple-400"
                            }`}
                          >
                            {isTaskCreated ? (
                              <Plus className="w-4 h-4" />
                            ) : isTaskCompleted ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : (
                              <CalendarIcon className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-neutral-800 dark:text-neutral-200 truncate">
                              <span className="text-neutral-900 dark:text-white font-black mr-1.5">{act.actor_name}</span>
                              {isTaskCreated
                                ? t("님이 신규 Task를 등록했습니다:")
                                : isTaskCompleted
                                ? t("님이 Task를 완료했습니다:")
                                : t("님이 전사 일정을 등록했습니다:")}
                              <span className="ml-1.5 text-blue-600 dark:text-blue-400 font-bold">"{act.target_title}"</span>
                            </p>
                            {act.branch_id && (
                              <span className="inline-block mt-0.5 text-[10px] text-neutral-400 font-semibold">
                                {t("지점")}: {act.branch_id}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] font-bold text-neutral-400">
                          {formatRelativeTime(act.created_at)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="h-[120px] shrink-0 w-full" />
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
                            <span className="flex items-center gap-1"><CalendarIcon className="w-3.5 h-3.5 text-neutral-400" />{t('마감일')}: {tItem.dueDate}</span>
                          </div>
                        </div>
                        <button onClick={() => handleToggleTaskStatus(tItem.id, tItem.status)} className={`px-3 py-1.5 rounded-full text-xs font-black self-start sm:self-center transition ${tItem.status === "COMPLETED" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"}`}>
                          {tItem.status === "COMPLETED" ? t('완료') : t('진행중')}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>

        {/* Frame 3: 전 지점 업무 현황 */}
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
                          {/* 누적 막대: 진행중(blue) / 완료(emerald) / 연체(rose) */}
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

                      {/* 펼침: 세부 Task 리스트 */}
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
