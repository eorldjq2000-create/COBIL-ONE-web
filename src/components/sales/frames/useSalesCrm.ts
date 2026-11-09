import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { v2List, v2Mutate } from "@/lib/v2/client";

/** SalesCrmFrame state, CRM fetch and create/advance handlers. */
export function useSalesCrm(canWrite: boolean) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<"opportunities" | "leads" | "customers">("opportunities");
  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showOppModal, setShowOppModal] = useState(false);
  const [showLeadModal, setShowLeadModal] = useState(false);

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
        v2List<any>("crm-opportunities", { limit: 100 }),
        v2List<any>("crm-leads", { limit: 100 }),
        v2List<any>("parties", { limit: 100 }),
      ]);
      setOpportunities((oppRes.rows || []).map((o: any) => ({
        id: o.id,
        opportunity_name: o.opportunity_no || o.title || `OPP-${o.id.slice(0, 8)}`,
        customer_name: o.party_name || o.customer_name || "",
        expected_amount: Number(o.expected_amount_krw ?? o.expected_amount ?? 0),
        stage: o.stage || "LEAD",
        win_probability: Number(o.probability ?? 20),
        status: o.status || "OPEN",
      })));
      setLeads((leadRes.rows || []).map((l: any) => ({
        id: l.id,
        lead_no: l.lead_no || `LEAD-${l.id.slice(0, 8)}`,
        company_name: l.name || l.company_name || "",
        contact_name: l.contact_name || l.name || "",
        contact_email: l.normalized_email || l.email || "",
        contact_phone: l.phone || "",
        status: l.status || "NEW",
      })));
      setCustomers((custRes.rows || []).map((c: any) => ({
        id: c.id,
        customer_name: c.trade_name || c.legal_name || c.party_code,
        business_number: c.tax_number || "",
        status: "ACTIVE",
      })));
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
      await v2Mutate("/api/v2/r/crm-leads", {
        method: "POST",
        body: JSON.stringify({
          lead_no: `LD-${Date.now().toString().slice(-6)}`,
          name: leadForm.company_name,
          normalized_email: leadForm.contact_email ? leadForm.contact_email.toLowerCase() : null,
          source: leadForm.interest_item || "CRM",
          converted_party_id: null,
          idempotency_key: crypto.randomUUID(),
        }),
      });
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
      await v2Mutate("/api/v2/r/crm-opportunities", {
        method: "POST",
        body: JSON.stringify({
          opportunity_no: `OPP-${Date.now().toString().slice(-6)}`,
          lead_id: null,
          party_id: null,
          stage: "LEAD",
          probability: Math.min(100, Math.max(0, oppForm.win_probability)),
          expected_amount_krw: oppForm.expected_amount || 0,
        }),
      });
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
      await v2Mutate(`/api/v2/sales/crm/${oppId}/act`, {
        method: "POST",
        body: JSON.stringify({
          entity: "opportunity",
          action: "TRANSITION",
          to_stage: nextStage,
        }),
      });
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
