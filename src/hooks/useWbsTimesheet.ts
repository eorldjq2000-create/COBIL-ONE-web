"use client";

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy, updateDoc, doc, addDoc, serverTimestamp } from "firebase/firestore";
import { toast } from "react-hot-toast";

export interface TaskCard {
  id: string;
  title: string;
  project: string;
  status: 'TODO' | 'IN_PROGRESS' | 'DONE';
  elapsedSeconds: number;
}

export function useWbsTimesheet() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [tasks, setTasks] = useState<TaskCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [clockInLocation, setClockInLocation] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newProject, setNewProject] = useState("일반 업무");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const HOURLY_RATE = 25000;

  useEffect(() => {
    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }
    const q = query(
      collection(db, "Companies", appUser.company_code, "Timesheets"),
      orderBy("created_at", "desc")
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs: TaskCard[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: data.title || "미지정 업무",
          project: data.project || "기본 프로젝트",
          status: data.status || "TODO",
          elapsedSeconds: Number(data.elapsedSeconds || 0)
        };
      });
      setTasks(docs);
      setLoading(false);
    }, (err) => {
      console.error("Timesheets sync error:", err);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [appUser?.company_code]);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (activeTaskId) {
      interval = setInterval(() => {
        setTasks(prev => prev.map(tk => 
          tk.id === activeTaskId ? { ...tk, elapsedSeconds: tk.elapsedSeconds + 1 } : tk
        ));
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [activeTaskId]);

  const moveTask = async (taskId: string, newStatus: TaskCard['status']) => {
    setTasks(prev => prev.map(tk => tk.id === taskId ? { ...tk, status: newStatus } : tk));
    
    if (newStatus === 'IN_PROGRESS') {
      setActiveTaskId(taskId);
    } else if (taskId === activeTaskId) {
      setActiveTaskId(null);
    }

    if (appUser?.company_code) {
      try {
        await updateDoc(doc(db, "Companies", appUser.company_code, "Timesheets", taskId), {
          status: newStatus
        });
        toast.success(t('타임시트 상태가 변경되었습니다.'));
      } catch (err: any) {
        console.error("Failed to update timesheet status:", err);
      }
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser?.company_code || !newTitle.trim()) {
      toast.error(t('업무 명칭을 입력해 주세요.'));
      return;
    }
    setIsSubmitting(true);
    try {
      await addDoc(collection(db, "Companies", appUser.company_code, "Timesheets"), {
        title: newTitle.trim(),
        project: newProject.trim() || "기본 프로젝트",
        status: "TODO",
        elapsedSeconds: 0,
        worker: appUser.user_name || "담당자",
        created_at: serverTimestamp()
      });
      toast.success(t('신규 WBS 업무가 생성되었습니다.'));
      setNewTitle("");
      setIsModalOpen(false);
    } catch (err: any) {
      console.error("Failed to add timesheet task:", err);
      toast.error(t('업무 생성 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClockIn = () => {
    setClockInLocation('A공장 제1섹터 (위치 태깅 완료)');
    toast.success(t('출근 위치 태깅이 정상 처리되었습니다.'));
  };

  const totalSeconds = tasks.reduce((acc, cur) => acc + cur.elapsedSeconds, 0);
  const totalLaborCost = (totalSeconds / 3600) * HOURLY_RATE;

  return {
    tasks,
    loading,
    activeTaskId,
    clockInLocation,
    isModalOpen,
    setIsModalOpen,
    newTitle,
    setNewTitle,
    newProject,
    setNewProject,
    isSubmitting,
    moveTask,
    handleCreateTask,
    handleClockIn,
    totalSeconds,
    totalLaborCost,
    HOURLY_RATE
  };
}
