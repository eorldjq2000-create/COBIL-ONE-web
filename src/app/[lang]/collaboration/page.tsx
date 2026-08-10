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
import { useAuth } from "@/contexts/AuthContext";
import { useCollaborationTasks } from "@/hooks/useCollaborationTasks";
import { useCompanyEvents } from "@/hooks/useCompanyEvents";
import { useCollaborationActivity, ActivityItem } from "@/hooks/useCollaborationActivity";
import { useRealtimePresence } from "@/hooks/useRealtimePresence";
import TaskModal from "@/components/collaboration/TaskModal";
import CompanyCalendar from "@/components/collaboration/CompanyCalendar";
import { CollabDashboardSection } from "@/components/collaboration/CollabDashboardSection";
import { CollabTasksSection } from "@/components/collaboration/CollabTasksSection";
import { CollabBranchesSection } from "@/components/collaboration/CollabBranchesSection";

function CollaborationContent() {
  const router = useRouter();
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const searchParams = useSearchParams();
  const tabParam = searchParams?.get("tab") || "dashboard";
  const focusParam = searchParams?.get("focus");
  const initialId = `collab-${tabParam}`;
  const [expandedBranch, setExpandedBranch] = React.useState<string | null>(null);
  const [highlightedTaskId, setHighlightedTaskId] = React.useState<string | null>(null);

  const { activeUsers, otherEditors } = useRealtimePresence(`collaboration-${tabParam}`, appUser);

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
        <CollabDashboardSection
          t={t}
          activeUsers={activeUsers}
          otherEditors={otherEditors}
          inProgressTasks={inProgressTasks}
          completedTasks={completedTasks}
          overdueTasks={overdueTasks}
          tasks={tasks}
          completionRate={completionRate}
          assigneeRankings={assigneeRankings}
          upcomingEvents={upcomingEvents}
          activities={activities}
          formatRelativeTime={formatRelativeTime}
        />

        <CollabTasksSection
          t={t}
          loadingTasks={loadingTasks}
          tasks={tasks}
          highlightedTaskId={highlightedTaskId}
          setIsTaskModalOpen={setIsTaskModalOpen}
          handleToggleTaskStatus={handleToggleTaskStatus}
        />

        <CollabBranchesSection
          t={t}
          branches={branches}
          tasks={tasks}
          expandedBranch={expandedBranch}
          setExpandedBranch={setExpandedBranch}
        />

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
