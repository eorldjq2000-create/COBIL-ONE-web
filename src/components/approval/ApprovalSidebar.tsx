"use client";

import React from 'react';
import { ApprovalCategory } from '@/hooks/useApprovalDashboard';
import { FileText, Clock, CheckSquare, Inbox, BookOpen, Settings, Calendar } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

import DigitalStampUploaderModal from '../user/DigitalStampUploaderModal';
import { useAuth } from '@/contexts/AuthContext';
import { Award } from 'lucide-react';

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

import { toast } from 'sonner';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export default function ApprovalSidebar({
  activeCategory,
  onSelectCategory,
  counts,
  targetMonth,
  setTargetMonth
}: ApprovalSidebarProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [showStampModal, setShowStampModal] = React.useState(false);
  const [isSavingStamp, setIsSavingStamp] = React.useState(false);

  const handleSaveStamp = async (stampUrl: string, metadata: { isOcrVerified: boolean; extractedText: string }) => {
    if (!appUser?.uid || !appUser?.company_code) {
      toast.error("로그인 유저 정보가 존재하지 않습니다.");
      return;
    }

    setIsSavingStamp(true);
    try {
      // 1. API 호출로 권한 검증 및 직인 등록 처리
      const res = await fetch("/api/workflow/stamp/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_uid: appUser.uid,
          user_role: appUser.role || "STAFF",
          target_type: "PERSONAL",
          stamp_url: stampUrl,
          extracted_name: metadata.extractedText,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json();
        throw new Error(errJson.error || "직인 등록 실패");
      }

      // 2. Firestore 유저 원장 문서에 stamp_url 업데이트
      const userRef = doc(db, "companies", appUser.company_code, "users", appUser.uid);
      await updateDoc(userRef, {
        stamp_url: stampUrl,
        stamp_verified: metadata.isOcrVerified,
        updated_at: new Date().toISOString(),
      });

      toast.success("전자 직인/도장 이미지가 성공적으로 반영되었습니다!");
      setShowStampModal(false);
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "도장 저장 처리 중 오류 발생");
    } finally {
      setIsSavingStamp(false);
    }
  };
  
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
        { id: "manage_forms" as ApprovalCategory, label: t('app.lblManageForms') || "결재 양식 관리" }
      ]
    }
  ];

  return (
    <aside className="w-full md:w-64 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 space-y-6 shadow-sm shrink-0">
      <DigitalStampUploaderModal
        isOpen={showStampModal}
        onClose={() => setShowStampModal(false)}
        targetName={appUser?.user_name || "사용자"}
        onSaveStamp={handleSaveStamp}
      />

      <div className="space-y-1">
        <label className="text-xs font-bold text-gray-400 dark:text-neutral-500 uppercase tracking-wider px-3 flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5" />
          {t('app.lblTargetMonth') || "조회 귀속월"}
        </label>
        <input
          type="month"
          value={targetMonth}
          onChange={(e) => setTargetMonth(e.target.value)}
          className="w-full px-3 py-2 bg-gray-50 dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded-xl text-xs font-bold text-gray-700 dark:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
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

      <div className="pt-4 border-t border-gray-100 dark:border-neutral-800">
        <button
          onClick={() => setShowStampModal(true)}
          className="w-full px-3 py-2 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border border-indigo-200 dark:border-indigo-800/50"
        >
          <Award className="w-4 h-4" /> {t('직인/인감 도장 설정')}
        </button>
      </div>
    </aside>
  );
}
