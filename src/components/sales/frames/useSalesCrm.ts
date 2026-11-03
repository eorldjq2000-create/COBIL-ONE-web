import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";

/** SalesCrmFrame state, CRM fetch and create/advance handlers (moved verbatim). */
export function useSalesCrm(canWrite: boolean) {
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
        throw new Error(data.error || t("단계 변경 실패"));
      }
      toast.success(t("단계가 {stage}(으)로 상향되었습니다.").replace("{stage}", nextStage));
      fetchCrmData();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return {
    activeTab, setActiveTab, opportunities, leads, customers, loading,
    showOppModal, setShowOppModal, showLeadModal, setShowLeadModal,
    leadForm, setLeadForm, oppForm, setOppForm,
    fetchCrmData, handleCreateLead, handleCreateOpp, handleAdvanceStage,
  };
}
