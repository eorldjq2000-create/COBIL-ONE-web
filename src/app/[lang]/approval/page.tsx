"use client";

import React, { Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from '@/contexts/AuthContext';
import PermissionGuard from '@/components/PermissionGuard';
import { useApprovalDashboard } from '@/hooks/useApprovalDashboard';
import ApprovalSidebar from '@/components/approval/ApprovalSidebar';
import ApprovalDocTable from '@/components/approval/ApprovalDocTable';
import ApprovalFormModal from '@/components/approval/ApprovalFormModal';
import ApprovalAiBriefingCard from '@/components/approval/ApprovalAiBriefingCard';
import ApprovalTimelineWidget from '@/components/approval/ApprovalTimelineWidget';
import ApprovalFormManage from '@/components/approval/ApprovalFormManage';
import { ApprovalKpiCards } from '@/components/approval/ApprovalKpiCards';
import { FileText, Plus } from "lucide-react";
import { useLanguage } from '@/contexts/LanguageContext';

function ApprovalContent() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const {
    loading,
    activeCategory,
    setActiveCategory,
    showFormModal,
    setShowFormModal,
    selectedDoc,
    setSelectedDoc,
    comment,
    setComment,
    filteredDocs,
    counts,
    handleCreateDocument,
    handleProcessDocument,
    handleReserveDocument,
    targetMonth,
    setTargetMonth
  } = useApprovalDashboard();

  const pendingTargetDoc = filteredDocs.find(d => d.status === "PENDING");

  return (
    <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6">
      {/* 상단 헤더 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm animate-in fade-in">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/30 rounded-lg text-indigo-650">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">{t('app.title') || "다목적 전자결재 시스템"}</h1>
            <p className="text-xs text-gray-400 mt-0.5">{t('app.subtitle') || "결재 기안, 휴가신청서 등 전자결재선 승인 관리"}</p>
          </div>
        </div>

        <button
          onClick={() => setShowFormModal(true)}
          className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1 transition"
        >
          <Plus className="w-4 h-4" /> {t('app.createDraft') || "결재 기안서 작성"}
        </button>
      </div>

      {/* 수신함 AI 결재 브리핑 카드 */}
      {pendingTargetDoc && (
        <ApprovalAiBriefingCard
          docTitle={String(pendingTargetDoc.title || "")}
          drafterName={String(pendingTargetDoc.requester_name || pendingTargetDoc.employee_name || "")}
          category={String(pendingTargetDoc.doc_type || "결재기안")}
          amount={typeof pendingTargetDoc.amount === 'number' ? pendingTargetDoc.amount : undefined}
          aiSummary={String(pendingTargetDoc.ai_summary || pendingTargetDoc.content || "")}
          onQuickApprove={
            (pendingTargetDoc.approver_name === appUser?.user_name)
              ? () => handleProcessDocument(pendingTargetDoc.id, "APPROVED")
              : undefined
          }
        />
      )}

      {/* 결재 현황 요약 KPI 카드 4종 */}
      <ApprovalKpiCards counts={counts} />

      {/* 선택된 기안서 실시간 수직 타임라인 뷰 */}
      {selectedDoc && (
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm">
          <ApprovalTimelineWidget
            steps={
              Array.isArray(selectedDoc.approval_line) && selectedDoc.approval_line.length > 0
                ? selectedDoc.approval_line.map((s, idx) => ({
                    step: s.step || idx + 1,
                    approver_name: s.approver_name || s.name || "결재자",
                    approver_rank: s.role || "",
                    status: (s.status === "APPROVED" || s.status === "REJECTED") ? (s.status as "APPROVED" | "REJECTED") : "PENDING",
                    processed_at: s.acted_at || "",
                    comment: s.comment || ""
                  }))
                : [
                    {
                      step: 1,
                      approver_name: String(selectedDoc.approver_name || "최고관리자"),
                      status: selectedDoc.status === "APPROVED" ? "APPROVED" : selectedDoc.status === "REJECTED" ? "REJECTED" : "PENDING",
                      processed_at: String(selectedDoc.processed_at || ""),
                      comment: String(selectedDoc.approver_comment || "")
                    }
                  ]
            }
            currentStepIndex={selectedDoc.current_step_index || 0}
            drafterName={String(selectedDoc.requester_name || selectedDoc.employee_name || selectedDoc.drafter_name || "")}
            created_at={
              typeof selectedDoc.created_at === 'string'
                ? selectedDoc.created_at
                : selectedDoc.created_at && typeof selectedDoc.created_at === 'object' && 'toDate' in selectedDoc.created_at && typeof selectedDoc.created_at.toDate === 'function'
                ? selectedDoc.created_at.toDate().toISOString()
                : ""
            }
          />
        </div>
      )}

      {/* 본문 레이아웃 (사이드바 + 메인 테이블 이원화) */}
      <div className="flex flex-col md:flex-row gap-6 items-start">
        <ApprovalSidebar
          activeCategory={activeCategory}
          onSelectCategory={setActiveCategory}
          counts={counts}
          targetMonth={targetMonth}
          setTargetMonth={setTargetMonth}
        />
        {activeCategory === 'form_manage' ? (
          <ApprovalFormManage />
        ) : (
          <ApprovalDocTable
            filteredDocs={filteredDocs}
            loading={loading}
            selectedDoc={selectedDoc}
            setSelectedDoc={setSelectedDoc}
            comment={comment}
            setComment={setComment}
            onProcess={handleProcessDocument}
            onReserve={handleReserveDocument}
            appUser={appUser}
          />
        )}
      </div>

      {/* 기안서 작성 모달 팝업 */}
      <ApprovalFormModal
        isOpen={showFormModal}
        onClose={() => setShowFormModal(false)}
        onSubmit={handleCreateDocument}
        appUser={appUser}
      />
    </div>
  );
}

export default function ApprovalPage() {
  const { t } = useLanguage();
  return (
    <SubscriptionGuard moduleId="approval">
      <PermissionGuard permissionKey="canViewApproval">
        <Suspense fallback={<div className="p-8 text-center text-gray-500">{t('결재 모듈 로딩 중...')}</div>}>
          <ApprovalContent />
        </Suspense>
      </PermissionGuard>
    </SubscriptionGuard>
  );
}
