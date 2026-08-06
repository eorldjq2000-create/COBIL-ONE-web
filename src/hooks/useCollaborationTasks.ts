"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { DEMO_BRANCHES, DEMO_TASKS } from "@/lib/demoData";
import { auth, db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy, addDoc, updateDoc, doc, serverTimestamp } from "firebase/firestore";
import { logCollaborationActivity } from "@/lib/collaborationActivity";
import { toast } from "react-hot-toast";

export interface TaskItem {
  id: string;
  title: string;
  assignee: string;
  status: "IN_PROGRESS" | "COMPLETED" | "PENDING";
  dueDate: string;
  branch_id?: string;
  created_at?: any;
}

export function useCollaborationTasks() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { isDemoMode } = useFeatureFlags();

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(true);

  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  const [newBranchId, setNewBranchId] = useState<string>("공통");

  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newAssignee, setNewAssignee] = useState(appUser?.user_name || "");
  const [newDueDate, setNewDueDate] = useState(new Date().toISOString().split("T")[0]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 1. 지점 목록 가져오기
  useEffect(() => {
    if (!appUser?.company_code) return;
    let isCancelled = false;
    (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch("/api/companies/branches", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          const normalizedBranches = (data.branches || []).map((b: any) =>
            typeof b === "string" ? { id: b, name: b } : b
          );
          if (!isCancelled) setBranches(normalizedBranches);
        }
      } catch (e) {
        console.error("Failed to fetch branches:", e);
      }
    })();
    return () => { isCancelled = true; };
  }, [appUser?.company_code]);

  // 2. Tasks 실시간 구독
  useEffect(() => {
    if (!appUser?.company_code) {
      setLoadingTasks(false);
      return;
    }
    const q = query(collection(db, "Companies", appUser.company_code, "Tasks"), orderBy("created_at", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      const docs = snap.docs.map(d => ({ id: d.id, ...d.data() as TaskItem }));
      setTasks(docs);
      setLoadingTasks(false);
    }, (err) => {
      console.error("Tasks sync error:", err);
      toast.error("협업 업무 목록 수신 실패");
      setLoadingTasks(false);
    });

    return () => unsub();
  }, [appUser?.company_code]);

  // Task 신규 등록
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser?.company_code || !newTitle.trim()) {
      toast.error(t('Task 제목을 입력해 주세요.'));
      return;
    }
    setIsSubmitting(true);
    try {
      const createdTitle = newTitle.trim();
      const createdAssignee = newAssignee || appUser?.user_name || "담당자";
      const targetBranch = newBranchId || "공통";

      await addDoc(collection(db, "Companies", appUser.company_code, "Tasks"), {
        title: createdTitle,
        assignee: createdAssignee,
        status: "IN_PROGRESS",
        dueDate: newDueDate,
        branch_id: targetBranch,
        created_at: serverTimestamp()
      });

      // 활동 로그 추가
      logCollaborationActivity(appUser.company_code, {
        type: "TASK_CREATED",
        actor_name: appUser.user_name || "사용자",
        target_title: createdTitle,
        branch_id: targetBranch,
      }).catch(console.error);

      toast.success(t('신규 Task가 등록되었습니다.'));
      setNewTitle("");
      setIsTaskModalOpen(false);
    } catch (err: any) {
      console.error("Failed to create task:", err);
      toast.error(t('Task 등록 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Task 상태 변경
  const handleToggleTaskStatus = async (taskId: string, currentStatus: string) => {
    if (!appUser?.company_code) return;
    const effectiveTasks = isDemoMode ? [...DEMO_TASKS as any, ...tasks] : tasks;
    const targetTask = effectiveTasks.find(tItem => tItem.id === taskId);
    const nextStatus = currentStatus === "IN_PROGRESS" ? "COMPLETED" : currentStatus === "COMPLETED" ? "PENDING" : "IN_PROGRESS";
    try {
      await updateDoc(doc(db, "Companies", appUser.company_code, "Tasks", taskId), {
        status: nextStatus
      });

      // COMPLETED 상태로 전환되는 시점에만 활동 로그 기록 (노이즈 방지)
      if (nextStatus === "COMPLETED" && targetTask) {
        logCollaborationActivity(appUser.company_code, {
          type: "TASK_COMPLETED",
          actor_name: appUser.user_name || "사용자",
          target_title: targetTask.title,
          branch_id: targetTask.branch_id,
        }).catch(console.error);
      }

      toast.success(t('Task 상태가 변경되었습니다.'));
    } catch (err: any) {
      console.error("Failed to update status:", err);
      toast.error(t('상태 변경 중 오류가 발생했습니다.'));
    }
  };

  const finalTasks = isDemoMode ? [...(DEMO_TASKS as any[]), ...tasks] : tasks;
  const finalBranches = isDemoMode ? [...DEMO_BRANCHES, ...branches] : branches;

  return {
    tasks: finalTasks,
    loadingTasks,
    branches: finalBranches,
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
  };
}
