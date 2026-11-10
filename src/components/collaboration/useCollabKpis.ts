import { useMemo, useCallback } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { TaskItem } from "@/hooks/useCollaborationTasks";
import { CompanyEvent } from "@/hooks/useCompanyEvents";

export function useCollabKpis(tasks: TaskItem[], events: CompanyEvent[]) {
  const { t } = useLanguage();

  // Relative time helper
  const formatRelativeTime = useCallback((timestamp: any) => {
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
  }, [t]);

  const todayStr = useMemo(() => new Date().toISOString().split("T")[0], []);

  const isDone = (status: string) => status === "COMPLETED" || status === "DONE";

  const inProgressTasks = useMemo(
    () => tasks.filter(tItem => tItem.status === "IN_PROGRESS"),
    [tasks]
  );
  const completedTasks = useMemo(
    () => tasks.filter(tItem => isDone(tItem.status)),
    [tasks]
  );
  const overdueTasks = useMemo(
    () => tasks.filter(tItem => !isDone(tItem.status) && tItem.dueDate && tItem.dueDate < todayStr),
    [tasks, todayStr]
  );
  const completionRate = useMemo(
    () => tasks.length > 0 ? Math.round((completedTasks.length / tasks.length) * 100) : 0,
    [tasks.length, completedTasks.length]
  );

  // Assignee Workload Ranking Top 5
  const assigneeRankings = useMemo(() => {
    const assigneeMap: Record<string, { assignee: string; inProgress: number; done: number; overdue: number; total: number }> = {};
    tasks.forEach(tItem => {
      const name = tItem.assignee || t('미지정');
      if (!assigneeMap[name]) {
        assigneeMap[name] = { assignee: name, inProgress: 0, done: 0, overdue: 0, total: 0 };
      }
      assigneeMap[name].total += 1;
      if (isDone(tItem.status)) {
        assigneeMap[name].done += 1;
      } else if (tItem.dueDate && tItem.dueDate < todayStr) {
        assigneeMap[name].overdue += 1;
      } else {
        assigneeMap[name].inProgress += 1;
      }
    });
    return Object.values(assigneeMap)
      .sort((a, b) => b.total - a.total || b.overdue - a.overdue)
      .slice(0, 5);
  }, [tasks, todayStr, t]);

  // Upcoming 7 Days Company Events Top 4
  const upcomingEvents = useMemo(() => {
    const nextWeekDate = new Date();
    nextWeekDate.setDate(nextWeekDate.getDate() + 7);
    const nextWeekStr = nextWeekDate.toISOString().split("T")[0];
    return events
      .filter(e => e.date >= todayStr && e.date <= nextWeekStr)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 4);
  }, [events, todayStr]);

  return {
    formatRelativeTime,
    inProgressTasks,
    completedTasks,
    overdueTasks,
    completionRate,
    assigneeRankings,
    upcomingEvents,
  };
}
