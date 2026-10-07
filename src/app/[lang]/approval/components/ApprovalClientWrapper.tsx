"use client";

import React, { useEffect, useState, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useApprovalDashboard } from '@/hooks/useApprovalDashboard';
import ApprovalSidebar from '@/components/approval/ApprovalSidebar';
import ApprovalDocTable from '@/components/approval/ApprovalDocTable';
import ApprovalFormModal from '@/components/approval/ApprovalFormModal';
import ProxyDelegationModal from '@/components/approval/ProxyDelegationModal';
import ApprovalAiBriefingCard from '@/components/approval/ApprovalAiBriefingCard';
import ApprovalTimelineWidget from '@/components/approval/ApprovalTimelineWidget';
import ApprovalFormManage from '@/components/approval/ApprovalFormManage';
import ApprovalPolicyManage from '@/components/approval/policy/ApprovalPolicyManage';
import ApprovalSearchBox from '@/components/approval/components/ApprovalSearchBox';
import { filterBySearch } from '@/hooks/approval-dashboard/filterUtils';
import { useApprovalPolicy } from '@/hooks/useApprovalPolicy';
import { ApprovalKpiCards } from '@/components/approval/ApprovalKpiCards';
import { FileText, Plus, Sparkles, BookOpen, UserCheck } from "lucide-react";
import { useLanguage } from '@/contexts/LanguageContext';
import { useGuideTour } from '@/contexts/GuideTourContext';

export function ApprovalClientWrapper() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const { startTour, openManual } = useGuideTour();
  const searchParams = useSearchParams();
  const {
    loading, activeCategory, setActiveCategory, showFormModal, setShowFormModal,
    selectedDoc, setSelectedDoc, comment, setComment, filteredDocs, counts,
    handleCreateDocument, handleProcessDocument, handleReserveDocument,
    targetMonth, setTargetMonth,
  } = useApprovalDashboard();

  const [searchQuery, setSearchQuery] = useState('');
  const [showProxyModal, setShowProxyModal] = useState(false);
  const searchedDocs = useMemo(() => filterBySearch(filteredDocs, searchQuery), [filteredDocs, searchQuery]);

  useEffect(() => {
    const tab = searchParams?.get("tab");
    if (tab === "mine") setActiveCategory("my_drafts");
    else if (tab === "pending") setActiveCategory("pending");
  }, [searchParams, setActiveCategory]);

  const pendingTargetDoc = filteredDocs.find(d => d.status === "PENDING");

  const handleStartApprovalTour = () => {
    startTour([
      { title: t("📑 스마트 전자결재 1분 가이드"), description: t("다단계 승인선, 모바일 터치 전자서명 및 부재 시 대리 결재(Proxy) 위임을 지원하는 스마트 결재 시스템입니다."), moduleKey: "approval" },
      { title: t("✍️ 디지털 서명 날인 & 원터치 승인"), description: t("PC 마우스 또는 스마트폰 터치 화면에서 캔버스에 직접 서명을 날인하여 법적 효력을 갖춘 결재를 완료합니다."), moduleKey: "approval" },
      { title: t("✈️ 부재자 대결(Proxy) 위임"), description: t("출장 및 휴가 기간 동안 대리 결재자에게 권한을 위임하여 결재 병목 현상을 방지합니다."), moduleKey: "approval" },
    ]);
  };

  const { policy } = useApprovalPolicy();

  return (
    <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6">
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

        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            onClick={handleStartApprovalTour}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-xl transition shadow-xs"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            {t("✨ 결재 1분 투어 ?")}
          </button>

          <button
            type="button"
            onClick={() => setShowProxyModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-xl transition shadow-xs"
          >
            <UserCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            {t("결재 위임")}
          </button>

          <button
            type="button"
            onClick={() => openManual("approval")}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 rounded-xl transition"
          >
            <BookOpen className="w-3.5 h-3.5 text-neutral-500" />
            {t("📖 결재 매뉴얼")}
          </button>

          <button
            onClick={() => setShowFormModal(true)}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1 transition"
          >
            <Plus className="w-4 h-4" /> {t('app.createDraft') || "결재 기안서 작성"}
          </button>
        </div>
      </div>

      {pendingTargetDoc && (
        <ApprovalAiBriefingCard
          docTitle={String(pendingTargetDoc.title || "")}
          drafterName={String(pendingTargetDoc.requester_name || pendingTargetDoc.employee_name || "")}
          category={String(pendingTargetDoc.doc_type || "결재기안")}
          amount={typeof pendingTargetDoc.amount === 'number' ? pendingTargetDoc.amount : undefined}
          aiSummary={pendingTargetDoc.ai_summary ? String(pendingTargetDoc.ai_summary) : ""}
          contentPreview={pendingTargetDoc.content ? String(pendingTargetDoc.content).slice(0, 200) : ""}
          onQuickApprove={
            (pendingTargetDoc.approver_name === appUser?.user_name)
              ? () => handleProcessDocument(pendingTargetDoc.id, "APPROVED")
              : undefined
          }
        />
      )}

      <ApprovalKpiCards counts={counts} />

      {selectedDoc && (
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm">
          <ApprovalTimelineWidget
            steps={Array.isArray(selectedDoc.approval_line) ? selectedDoc.approval_line.map((s: any, idx: number) => ({
              step: s.step || idx + 1,
              approver_name: s.approver_name || s.name || "결재자",
              approver_rank: s.rank || s.role || "사원",
              status: s.status === "APPROVED" || s.status === "REJECTED" ? s.status : "PENDING",
              processed_at: s.actedAt || s.approved_at || "",
              comment: s.comment || ""
            })) : []}
            currentStepIndex={selectedDoc.current_step_index || 0}
            drafterName={String(selectedDoc.requester_name || selectedDoc.employee_name || selectedDoc.drafter_name || "")}
            created_at={typeof selectedDoc.created_at === 'string' ? selectedDoc.created_at : selectedDoc.created_at?.toDate?.()?.toISOString?.() || ""}
          />
        </div>
      )}

      <ApprovalSearchBox searchQuery={searchQuery} onSearchChange={setSearchQuery} />

      <div className="flex flex-col md:flex-row gap-6 md:items-start">
        <ApprovalSidebar
          activeCategory={activeCategory}
          onSelectCategory={setActiveCategory}
          counts={counts}
          targetMonth={targetMonth}
          setTargetMonth={setTargetMonth}
        />
        {activeCategory === 'form_manage' ? (
          <ApprovalFormManage />
        ) : activeCategory === 'policy_settings' ? (
          <ApprovalPolicyManage />
        ) : (
          <ApprovalDocTable
            filteredDocs={searchedDocs}
            loading={loading}
            selectedDoc={selectedDoc}
            setSelectedDoc={setSelectedDoc}
            comment={comment}
            setComment={setComment}
            onProcess={handleProcessDocument}
            onReserve={handleReserveDocument}
            appUser={appUser}
            policy={policy}
          />
        )}
      </div>

      <ApprovalFormModal
        isOpen={showFormModal}
        onClose={() => setShowFormModal(false)}
        onSubmit={handleCreateDocument}
        appUser={appUser}
      />

      {showProxyModal && (
        <ProxyDelegationModal
          isOpen={showProxyModal}
          onClose={() => setShowProxyModal(false)}
        />
      )}
    </div>
  );
}
