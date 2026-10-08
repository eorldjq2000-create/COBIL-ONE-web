"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Target, Plus } from "lucide-react";
import { toast } from "sonner";

import { CrmOpportunitiesTab } from "./crm/CrmOpportunitiesTab";
import { CrmLeadsTab } from "./crm/CrmLeadsTab";
import { CrmCustomersTab } from "./crm/CrmCustomersTab";
import { CrmLeadModal } from "./crm/CrmLeadModal";
import { CrmOpportunityModal } from "./crm/CrmOpportunityModal";

interface SalesCrmFrameProps {
  canWrite?: boolean;
}

export default function SalesCrmFrame({ canWrite = true }: SalesCrmFrameProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<"opportunities" | "leads" | "customers">("opportunities");
  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showOppModal, setShowOppModal] = useState(false);
  const [showLeadModal, setShowLeadModal] = useState(false);

  // 폼 상태
  const [leadForm, setLeadForm] = useState({
    company_name: "", contact_name: "", contact_phone: "",
    contact_email: "", interest_item: "", estimated_budget: 0,
  });

  const [oppForm, setOppForm] = useState({
    opportunity_name: "", customer_name: "", expected_amount: 0,
    expected_close_date: "", win_probability: 20,
  });

  const fetchCrmData = async () => {
    setLoading(true);
    try {
      const [oppRes, leadRes, custRes] = await Promise.all([
        fetch("/api/sales/crm/opportunities"),
        fetch("/api/sales/crm/leads"),
        fetch("/api/sales/crm/customers"),
      ]);

      if (oppRes.ok) {
        const data = await oppRes.json();
        setOpportunities(data.opportunities || []);
      }
      if (leadRes.ok) {
        const data = await leadRes.json();
        setLeads(data.leads || []);
      }
      if (custRes.ok) {
        const data = await custRes.json();
        setCustomers(data.customers || []);
      }
    } catch (err) {
      console.error("CRM fetch failed", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCrmData();
  }, []);

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadForm.company_name || !leadForm.contact_name) {
      toast.error(t("필수 정보를 입력하세요."));
      return;
    }
    try {
      const res = await fetch("/api/sales/crm/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(leadForm),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t("리드 등록 실패"));
      }
      toast.success(t("신규 리드가 성공적으로 등록되었습니다."));
      setShowLeadModal(false);
      setLeadForm({ company_name: "", contact_name: "", contact_phone: "", contact_email: "", interest_item: "", estimated_budget: 0 });
      fetchCrmData();
    } catch (err: any) {
      toast.error(err.message || t("등록 실패"));
    }
  };

  const handleCreateOpp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oppForm.opportunity_name || !oppForm.customer_name) {
      toast.error(t("필수 정보를 입력하세요."));
      return;
    }
    try {
      const res = await fetch("/api/sales/crm/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(oppForm),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t("영업 기회 등록 실패"));
      }
      toast.success(t("신규 영업 기회가 등록되었습니다."));
      setShowOppModal(false);
      setOppForm({ opportunity_name: "", customer_name: "", expected_amount: 0, expected_close_date: "", win_probability: 20 });
      fetchCrmData();
    } catch (err: any) {
      toast.error(err.message || t("등록 실패"));
    }
  };

  const handleAdvanceStage = async (oppId: string, currentStage: string) => {
    if (!canWrite) return;
    const nextMap: Record<string, string> = {
      LEAD: "QUALIFIED", QUALIFIED: "PROPOSAL", PROPOSAL: "NEGOTIATION", NEGOTIATION: "WON"
    };
    const nextStage = nextMap[currentStage];
    if (!nextStage) return;

    try {
      const res = await fetch("/api/sales/crm/opportunities", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ opportunityId: oppId, nextStage }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "단계 변경 실패");
      }
      toast.success(t(`단계가 ${nextStage}(으)로 상향되었습니다.`));
      fetchCrmData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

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
