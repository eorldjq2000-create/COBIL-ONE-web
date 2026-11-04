"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Target, Plus, Loader2 } from "lucide-react";

import { CrmOpportunitiesTab } from "./crm/CrmOpportunitiesTab";
import { CrmLeadsTab } from "./crm/CrmLeadsTab";
import { CrmCustomersTab } from "./crm/CrmCustomersTab";
import { CrmLeadModal } from "./crm/CrmLeadModal";
import { CrmOpportunityModal } from "./crm/CrmOpportunityModal";
import { useSalesCrm } from "./useSalesCrm";

interface SalesCrmFrameProps {
  canWrite?: boolean;
}

export default function SalesCrmFrame({ canWrite = true }: SalesCrmFrameProps) {
  const { t } = useLanguage();
  const {
    activeTab, setActiveTab, opportunities, leads, customers, loading,
    showOppModal, setShowOppModal, showLeadModal, setShowLeadModal,
    leadForm, setLeadForm, oppForm, setOppForm,
    fetchCrmData, handleCreateLead, handleCreateOpp, handleAdvanceStage,
  } = useSalesCrm(canWrite);

  return (
    <div className="w-full h-full p-6 flex flex-col space-y-4 overflow-y-auto bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100">
      {/* 상단 헤더 & 탭 네비게이션 */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Target className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            {t("스마트 CRM & 영업 파이프라인")}
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {t("리드 발굴, 고객사 이력 관리 및 영업 기회 단계별 성약 파이프라인")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex bg-neutral-200 dark:bg-neutral-800 p-1 rounded-lg">
            <button
              onClick={() => setActiveTab("opportunities")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activeTab === "opportunities"
                  ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
                  : "text-neutral-600 dark:text-neutral-400"
              }`}
            >
              {t("영업 기회")} ({opportunities.length})
            </button>
            <button
              onClick={() => setActiveTab("leads")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activeTab === "leads"
                  ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
                  : "text-neutral-600 dark:text-neutral-400"
              }`}
            >
              {t("리드 풀")} ({leads.length})
            </button>
            <button
              onClick={() => setActiveTab("customers")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activeTab === "customers"
                  ? "bg-white dark:bg-neutral-700 text-indigo-600 dark:text-indigo-300 shadow"
                  : "text-neutral-600 dark:text-neutral-400"
              }`}
            >
              {t("고객사 관리")} ({customers.length})
            </button>
          </div>

          {canWrite && activeTab === "opportunities" && (
            <button
              onClick={() => setShowOppModal(true)}
              className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              {t("+ 영업 기회 등록")}
            </button>
          )}

          {canWrite && activeTab === "leads" && (
            <button
              onClick={() => setShowLeadModal(true)}
              className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              {t("+ 신규 리드 발굴")}
            </button>
          )}
        </div>
      </div>

      {/* 탭별 뷰 컴포넌트 */}
      {loading ? (
        <div className="flex-1 flex flex-col items-center justify-center p-12 text-neutral-400 space-y-3 bg-white dark:bg-neutral-800/50 rounded-2xl border border-neutral-200 dark:border-neutral-800">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600 dark:text-indigo-400" />
          <p className="text-xs font-medium">{t("데이터를 불러오는 중...")}</p>
        </div>
      ) : (
        <>
      {activeTab === "opportunities" && (
        <div className={canWrite ? "flex-1 flex flex-col" : "flex-1 flex flex-col [&_button]:hidden"}>
          <CrmOpportunitiesTab
            opportunities={opportunities}
            onAdvanceStage={handleAdvanceStage}
          />
        </div>
      )}
      {activeTab === "leads" && <CrmLeadsTab leads={leads} canWrite={canWrite} onRefresh={fetchCrmData} />}
      {activeTab === "customers" && <CrmCustomersTab customers={customers} canWrite={canWrite} onRefresh={fetchCrmData} />}
        </>
      )}

      {/* 모달 컴포넌트 */}
      <CrmLeadModal
        isOpen={showLeadModal}
        onClose={() => setShowLeadModal(false)}
        leadForm={leadForm}
        setLeadForm={setLeadForm}
        onSubmit={handleCreateLead}
      />

      <CrmOpportunityModal
        isOpen={showOppModal}
        onClose={() => setShowOppModal(false)}
        oppForm={oppForm}
        setOppForm={setOppForm}
        onSubmit={handleCreateOpp}
      />
    </div>
  );
}
