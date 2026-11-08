"use client";

import React, { Suspense, useState, useEffect } from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useLanguage } from "@/contexts/LanguageContext";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import { useSearchParams, useRouter, useParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useCollaborationTasks } from "@/hooks/useCollaborationTasks";
import { useCompanyEvents } from "@/hooks/useCompanyEvents";
import { useCollaborationActivity } from "@/hooks/useCollaborationActivity";
import { useRealtimePresence } from "@/hooks/useRealtimePresence";
import TaskModal from "@/components/collaboration/TaskModal";
import { CollabDashboardSection } from "@/components/collaboration/CollabDashboardSection";
import { CollabTasksSection } from "@/components/collaboration/CollabTasksSection";
import { CollabBranchesSection } from "@/components/collaboration/CollabBranchesSection";
import { CollabCalendarSection } from "@/components/collaboration/CollabCalendarSection";
import { useCollabKpis } from "@/components/collaboration/useCollabKpis";
import CollaborationV2Provider from '@/components/collaboration/CollaborationV2Provider';
import V2LoadState from '@/components/collaboration/V2LoadState';
import UnavailableFeature from '@/components/collaboration/UnavailableFeature';

function CollaborationInner() {
  const router = useRouter();
  const { t } = useLanguage();
  const lang = (useParams()?.lang as string) || "ko";
  const { appUser } = useAuth();
  const searchParams = useSearchParams();
  const tabParam = searchParams?.get("tab") || "dashboard";
  const focusParam = searchParams?.get("focus");
  const initialId = `collab-${tabParam}`;
  const [expandedBranch, setExpandedBranch] = useState<string | null>(null);
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);

  const { activeUsers, otherEditors } = useRealtimePresence(`collaboration-${tabParam}`, appUser);

  const {
    tasks,
    members,
    error,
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

  const { events } = useCompanyEvents();
  const { activities } = useCollaborationActivity();

  const {
    formatRelativeTime,
    inProgressTasks,
    completedTasks,
    overdueTasks,
    completionRate,
    assigneeRankings,
    upcomingEvents,
  } = useCollabKpis(tasks, events);

  // Focus parameter handling for deep-link highlighting & inner card scroll
  useEffect(() => {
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
      const newUrl = route === "dashboard" ? `/${lang}/collaboration` : `/${lang}/collaboration?tab=${route}`;
      router.replace(newUrl, { scroll: false });
    }
  };

  return (
    <>
      <V2LoadState error={error} />
      <UnavailableFeature title={t("실시간 접속자·활동 피드")} />
      <SnapScrollContainer 
        initialId={initialId} 
        onSnapChange={handleSnapChange}
      >
        <section id="collab-dashboard" className="w-full shrink-0">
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
        </section>

        <section id="collab-tasks" className="w-full shrink-0">
          <CollabTasksSection
            t={t}
            loadingTasks={loadingTasks}
            tasks={tasks}
            highlightedTaskId={highlightedTaskId}
            setIsTaskModalOpen={setIsTaskModalOpen}
            handleToggleTaskStatus={handleToggleTaskStatus}
          />
        </section>

        <section id="collab-branches" className="w-full shrink-0">
          <UnavailableFeature title={t("지점별 업무 현황")} />
        </section>

        <section id="collab-calendar" className="w-full shrink-0">
          <CollabCalendarSection />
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
        members={members}
        isSubmitting={isSubmitting}
      />
    </>
  );
}

export default function CollaborationContent() {
  const { t } = useLanguage();
  return (
    <SubscriptionGuard moduleId="core">
      <Suspense fallback={<div className="p-8 text-center text-gray-400">{t('로딩 중...')}</div>}>
        <CollaborationV2Provider><CollaborationInner /></CollaborationV2Provider>
      </Suspense>
    </SubscriptionGuard>
  );
}
