"use client";

import React, { Suspense, useState, useEffect } from "react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { 
  Building2, Users, CheckCircle2, Clock, FileText, 
  Plus, Calendar as CalendarIcon, MessageSquare, AlertCircle
} from "lucide-react";
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy } from "firebase/firestore";

interface TaskItem {
  id: string;
  title: string;
  assignee: string;
  status: "IN_PROGRESS" | "COMPLETED" | "PENDING";
  dueDate: string;
}

function CollaborationContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [activeTab, setActiveTab] = useState<"tasks" | "notice">("tasks");
  const [notices, setNotices] = useState<any[]>([]);

  // 팀 전용 Task 상태
  const [tasks, setTasks] = useState<TaskItem[]>([
    { id: "t-1", title: "2026 하반기 수발주 및 재고 실사 계획 수립", assignee: appUser?.user_name || "담당자", status: "IN_PROGRESS", dueDate: "2026-07-30" },
    { id: "t-2", title: "지점별 부가세 매입/매출 세금계산서 대사", assignee: "회계팀", status: "PENDING", dueDate: "2026-07-25" },
    { id: "t-3", title: "신규 BOM 레시피 안전 재고 수량 조율", assignee: "생산팀", status: "COMPLETED", dueDate: "2026-07-20" }
  ]);

  useEffect(() => {
    if (!appUser?.company_code) return;
    const q = query(collection(db, "Companies", appUser.company_code, "Notices"), orderBy("created_at", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setNotices(docs);
    });
    return () => unsub();
  }, [appUser?.company_code]);

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6 min-h-screen">
      {/* 헤더 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 rounded-xl">
            <Building2 className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-neutral-900 dark:text-white">
              {t('팀 협업 대시보드')}
            </h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
              {t('전사 팀별 Task 업무 진행률, 협업 문서 및 공유 공지사항 통합 모니터링')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab("tasks")}
            className={`px-4 py-2.5 rounded-xl font-bold text-xs transition ${
              activeTab === "tasks" ? "bg-blue-600 text-white shadow-md" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
            }`}
          >
            📋 {t('팀 Task 업무')}
          </button>
          <button
            onClick={() => setActiveTab("notice")}
            className={`px-4 py-2.5 rounded-xl font-bold text-xs transition ${
              activeTab === "notice" ? "bg-blue-600 text-white shadow-md" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
            }`}
          >
            📢 {t('전사 공유 공지')}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center gap-4">
          <div className="p-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 rounded-xl">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-neutral-400 font-bold">{t('진행 중인 Task')}</p>
            <h3 className="text-xl font-black text-neutral-900 dark:text-white mt-0.5">
              {tasks.filter(t => t.status === "IN_PROGRESS").length}건
            </h3>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center gap-4">
          <div className="p-3 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 rounded-xl">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-neutral-400 font-bold">{t('완료된 업무')}</p>
            <h3 className="text-xl font-black text-neutral-900 dark:text-white mt-0.5">
              {tasks.filter(t => t.status === "COMPLETED").length}건
            </h3>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center gap-4">
          <div className="p-3 bg-purple-50 dark:bg-purple-900/30 text-purple-600 rounded-xl">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-neutral-400 font-bold">{t('전사 등록 공지사항')}</p>
            <h3 className="text-xl font-black text-neutral-900 dark:text-white mt-0.5">
              {notices.length}건
            </h3>
          </div>
        </div>
      </div>

      {/* Main Tab Body */}
      {activeTab === "tasks" ? (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-4">
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-blue-500" />
              {t('전사 팀별 Task 진행 목록')}
            </h3>
          </div>

          <div className="space-y-3">
            {tasks.map(tItem => (
              <div key={tItem.id} className="p-4 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-bold text-sm text-neutral-900 dark:text-white">{tItem.title}</h4>
                  <p className="text-xs text-neutral-400 mt-1 flex items-center gap-3">
                    <span>👤 담당: {tItem.assignee}</span>
                    <span>📅 마감일: {tItem.dueDate}</span>
                  </p>
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-black self-start sm:self-center ${
                  tItem.status === "COMPLETED" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" :
                  tItem.status === "IN_PROGRESS" ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" :
                  "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300"
                }`}>
                  {tItem.status === "COMPLETED" ? "완료" : tItem.status === "IN_PROGRESS" ? "진행중" : "대기"}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm space-y-4">
          <h3 className="font-extrabold text-base text-neutral-900 dark:text-white flex items-center gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-4">
            <MessageSquare className="w-5 h-5 text-purple-500" />
            {t('전사 공유 공지사항')}
          </h3>

          <div className="space-y-3">
            {notices.map((n, i) => (
              <div key={n.id || i} className="p-4 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl space-y-1">
                <h4 className="font-bold text-sm text-neutral-900 dark:text-white">{n.title}</h4>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">{n.content}</p>
              </div>
            ))}
            {notices.length === 0 && (
              <p className="text-xs text-neutral-400 italic text-center py-6">{t('등록된 전사 공지사항이 없습니다.')}</p>
            )}
          </div>
        </div>
      )}
    </div>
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
