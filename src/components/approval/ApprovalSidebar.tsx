"use client";

import React from 'react';
import { ApprovalCategory } from '@/hooks/useApprovalDashboard';
import { FileText, Clock, CheckSquare, Inbox, BookOpen, Settings, Calendar } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

interface ApprovalSidebarProps {
  activeCategory: ApprovalCategory;
  onSelectCategory: (cat: ApprovalCategory) => void;
  counts: {
    pending: number;
    processed: number;
    my_progress: number;
    all_docs: number;
  };
  targetMonth: string;
  setTargetMonth: (month: string) => void;
}

export default function ApprovalSidebar({
  activeCategory,
  onSelectCategory,
  counts,
  targetMonth,
  setTargetMonth
}: ApprovalSidebarProps) {
  const { t } = useLanguage();
  
  const menuGroups = [
    {
      title: t('app.menuMyApproval') || "내 결재",
      icon: CheckSquare,
      items: [
        { id: "pending" as ApprovalCategory, label: t('app.lblPending') || "승인 대기", count: counts.pending },
        { id: "to_check" as ApprovalCategory, label: t('app.lblToCheck') || "확인할 문서" },
        { id: "processed" as ApprovalCategory, label: t('app.lblProcessed') || "내가 처리한 문서", count: counts.processed }
      ]
    },
    {
      title: t('app.menuMyDocs') || "내 문서",
      icon: FileText,
      items: [
        { id: "my_drafts" as ApprovalCategory, label: t('app.lblMyDrafts') || "내가 기안" },
        { id: "my_progress" as ApprovalCategory, label: t('app.lblMyProgress') || "진행 중", count: counts.my_progress },
        { id: "my_completed" as ApprovalCategory, label: t('app.lblCompleted') || "완료" },
        { id: "my_rejected" as ApprovalCategory, label: t('app.lblRejected') || "반려" },
        { id: "my_temp" as ApprovalCategory, label: t('app.lblTemp') || "임시 저장" }
      ]
    },
    {
      title: t('app.menuDocBox') || "문서함",
      icon: Inbox,
      items: [
        { id: "all_docs" as ApprovalCategory, label: t('app.lblAllDocs') || "전체 문서", count: counts.all_docs },
        { id: "ref_docs" as ApprovalCategory, label: t('app.lblRefDocs') || "참조 문서" }
      ]
    },
    {
      title: t('app.menuManage') || "관리",
      icon: Settings,
      items: [
        { id: "form_manage" as ApprovalCategory, label: t('app.lblFormManage') || "결재 양식 관리" }
      ]
    }
  ];

  return (
    <aside className="w-full md:w-64 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-4 shadow-sm h-fit shrink-0 space-y-6">
      {/* 📅 Month Picker */}
      <div className="space-y-2 mb-4">
        <h3 className="text-xs font-bold text-gray-400 dark:text-neutral-500 uppercase tracking-wider px-3 flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5" />
          {t('app.lblSearchMonth') || "조회 월 선택"}
        </h3>
        <div className="px-3">
          <input
            type="month"
            value={targetMonth}
            onChange={(e) => setTargetMonth(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl text-xs bg-transparent text-gray-800 dark:text-white focus:outline-none"
          />
        </div>
      </div>

      {menuGroups.map((group, gIdx) => {
        const GroupIcon = group.icon;
        return (
          <div key={gIdx} className="space-y-2">
            <h3 className="text-xs font-bold text-gray-400 dark:text-neutral-500 uppercase tracking-wider px-3 flex items-center gap-1.5">
              <GroupIcon className="w-3.5 h-3.5" />
              {group.title}
            </h3>
            <ul className="space-y-1">
              {group.items.map((item) => {
                const isActive = activeCategory === item.id;
                return (
                  <li key={item.id}>
                    <button
                      onClick={() => onSelectCategory(item.id)}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold transition flex items-center justify-between ${
                        isActive
                          ? "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-650 dark:text-indigo-400"
                          : "text-gray-600 hover:bg-gray-50 dark:text-neutral-300 dark:hover:bg-neutral-850"
                      }`}
                    >
                      <span>{item.label}</span>
                      {item.count !== undefined && item.count > 0 && (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                          isActive
                            ? "bg-indigo-600 text-white"
                            : "bg-red-500 text-white"
                        }`}>
                          {item.count}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </aside>
  );
}
