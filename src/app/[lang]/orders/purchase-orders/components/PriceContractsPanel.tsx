"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { useClientsData } from "@/hooks/clients/useClientsData";
import ModalPortal from "@/components/common/ModalPortal";
import { Search, Plus, X, Sparkles, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import type { VendorItemPriceContract, BestVendorRecommendation } from "@/types/priceMaster";
import { toKstDateString } from "@/lib/kst";
import { validateContractForm, contractStatus, ContractStatus, PriceContractFormState, ALLOWED_CONTRACT_CURRENCIES, calculateBestVendorRecommendation } from "./priceContract.logic";
import { v2AuthFetch } from '@/lib/v2/authFetch';

function formatNum(n: number | string | undefined | null): string {
  const num = Number(n);
  return Number.isFinite(num) ? new Intl.NumberFormat("ko-KR").format(num) : "0";
}

export default function PriceContractsPanel() {
  const { t } = useLanguage(), { appUser } = useAuth();
  const { serverClients } = useClientsData({ company_code: appUser?.company_code });
  const [searchItemId, setSearchItemId] = useState(""), [searchQty, setSearchQty] = useState<number | string>(100);
  const [contracts, setContracts] = useState<VendorItemPriceContract[]>([]), [recommendation, setRecommendation] = useState<BestVendorRecommendation | null>(null);
  const [loading, setLoading] = useState(false), [isModalOpen, setIsModalOpen] = useState(false), [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<PriceContractFormState>({
    item_id: "", item_name: "", vendor_id: "", contract_unit_price: "", currency: "KRW", moq: 1, lead_time_days: 3, valid_from: "", valid_to: "",
  });

  const fetchContracts = useCallback(async () => {
    setLoading(true);
    try {
      const q = Number(searchQty) > 0 ? Number(searchQty) : 100;
      const [rulesRes, listsRes] = await Promise.all([v2AuthFetch("/api/v2/r/price-rules?limit=200"), v2AuthFetch("/api/v2/r/price-lists?limit=200")]);
      if (rulesRes.ok) {
        const rulesData = await rulesRes.json();
        const listsData = listsRes.ok ? await listsRes.json() : { rows: [] };
        const listMap = new Map<string, any>((Array.isArray(listsData.rows) ? listsData.rows : []).map((l: any) => [l.id, l]));
        const clientMap = new Map(serverClients.map((c) => [c.id, c.client_name]));
        const mapped: VendorItemPriceContract[] = (Array.isArray(rulesData.rows) ? rulesData.rows : []).map((r: any) => {
          const list = listMap.get(r.price_list_id);
          return {
            id: r.id, item_id: r.item_id || r.id, item_name: list?.name || r.item_id || "", vendor_id: r.party_id || "",
            vendor_name: clientMap.get(r.party_id) || r.party_id || "-", contract_unit_price: Number(r.unit_price || 0),
            currency: (list?.currency_code || "KRW") as VendorItemPriceContract["currency"], moq: Number(r.min_quantity || 1), lead_time_days: 3,
            valid_from: r.valid_from ? String(r.valid_from).slice(0, 10) : "", valid_to: r.valid_to ? String(r.valid_to).slice(0, 10) : "",
            is_active: list?.status !== "EXPIRED",
          };
        });
        const keyword = searchItemId.trim();
        const filtered = keyword ? mapped.filter((c) => c.item_id.includes(keyword) || c.item_name.includes(keyword)) : mapped;
        setContracts(filtered);
        setRecommendation(calculateBestVendorRecommendation(filtered, q));
      }
    } finally { setLoading(false); }
  }, [searchItemId, searchQty, serverClients]);

  useEffect(() => { fetchContracts(); }, [fetchContracts]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateContractForm(form);
    if (errs.length > 0) {
      const msg = errs.includes("EMPTY_ITEM_ID") ? t("품목 ID를 입력하세요.") : errs.includes("EMPTY_VENDOR_ID") ? t("거래처를 선택하세요.") : errs.includes("INVALID_UNIT_PRICE") ? t("계약 단가는 0보다 큰 유한수여야 합니다.") : errs.includes("INVALID_MOQ") ? t("MOQ는 양의 정수여야 합니다.") : errs.includes("INVALID_LEAD_TIME") ? t("리드타임은 0 이상 365 이하의 정수여야 합니다.") : errs.includes("INVALID_DATE_RANGE") ? t("종료일은 시작일 이후여야 합니다.") : t("입력 정보를 확인하세요.");
      toast.error(msg); return;
    }
    setSubmitting(true);
    try {
      const currency = (form.currency || "KRW").toUpperCase(), validFrom = form.valid_from?.trim() || toKstDateString(), validTo = form.valid_to?.trim() || null;
      const listRes = await v2AuthFetch("/api/v2/r/price-lists?limit=50");
      const listData = listRes.ok ? await listRes.json() : { rows: [] };
      let priceListId = (listData.rows || []).find((l: any) => l.currency_code === currency)?.id;
      if (!priceListId) {
        const createdRes = await v2AuthFetch("/api/v2/r/price-lists", {
          method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify({ code: `PL-${Date.now()}`, name: form.item_name?.trim() || form.item_id.trim(), currency_code: currency, valid_from: validFrom, valid_to: validTo }),
        });
        const created = await createdRes.json().catch(() => ({}));
        if (!createdRes.ok || !created.id) { toast.error(created.error?.message || created.error || t("단가 계약 등록에 실패했습니다.")); return; }
        priceListId = created.id;
      }
      const ruleRes = await v2AuthFetch("/api/v2/r/price-rules", {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ price_list_id: priceListId, item_id: form.item_id.trim(), party_id: form.vendor_id, min_quantity: String(form.moq ? Number(form.moq) : 1), unit_price: String(Number(form.contract_unit_price)), valid_from: validFrom, valid_to: validTo }),
      });
      if (ruleRes.ok || ruleRes.status === 201) {
        toast.success(t("단가 계약이 등록되었습니다.")); setIsModalOpen(false);
        setForm({ item_id: "", item_name: "", vendor_id: "", contract_unit_price: "", currency: "KRW", moq: 1, lead_time_days: 3, valid_from: "", valid_to: "" });
        fetchContracts();
      } else { const d = await ruleRes.json().catch(() => ({})); toast.error(d.error?.message || d.error || t("단가 계약 등록에 실패했습니다.")); }
    } finally { setSubmitting(false); }
  };

  const renderBadge = (status: ContractStatus) => {
    const cls: Record<ContractStatus, string> = {
      ACTIVE: "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300",
      EXPIRED: "bg-neutral-100 dark:bg-neutral-800 text-neutral-500",
      SCHEDULED: "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300",
      INACTIVE: "bg-rose-100 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300",
    };
    return <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${cls[status] || cls.ACTIVE}`}>{t(status)}</span>;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
            <input type="text" value={searchItemId} onChange={(e) => setSearchItemId(e.target.value)} placeholder={t("품목 ID")} className="w-full pl-9 pr-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm outline-none" />
          </div>
          <div className="w-28">
            <input type="number" min={1} value={searchQty} onChange={(e) => setSearchQty(e.target.value)} placeholder={t("수량")} className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm outline-none" />
          </div>
          <button type="button" onClick={fetchContracts} disabled={loading} className="px-4 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />{t("조회")}
          </button>
        </div>
        <button type="button" onClick={() => setIsModalOpen(true)} className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/20">
          <Plus className="w-4 h-4" />{t("단가 계약 등록")}
        </button>
      </div>

      {recommendation && (
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/20 dark:to-indigo-950/20 border border-blue-200 dark:border-blue-900/50 rounded-3xl p-5 shadow-sm">
          <div className="flex items-center gap-2 font-bold text-blue-900 dark:text-blue-300 mb-2"><Sparkles className="w-5 h-5 text-blue-600" /><span>{t("최저가 추천 공급사")}</span></div>
          {recommendation.bestVendor ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
              <div className="bg-white/80 dark:bg-neutral-900/80 p-3 rounded-2xl"><span className="text-neutral-500 text-xs block">{t("추천 공급사")}</span><span className="font-bold text-base">{recommendation.bestVendor.vendor_name}</span></div>
              <div className="bg-white/80 dark:bg-neutral-900/80 p-3 rounded-2xl"><span className="text-neutral-500 text-xs block">{t("단가")} / {t("예상 총액")}</span><span className="font-bold text-base">{formatNum(recommendation.bestVendor.contract_unit_price)} {recommendation.bestVendor.currency}</span><span className="text-xs text-neutral-500 ml-1">({formatNum(recommendation.totalEstimatedCost)} {recommendation.bestVendor.currency})</span></div>
              <div className="bg-white/80 dark:bg-neutral-900/80 p-3 rounded-2xl"><span className="text-neutral-500 text-xs block">{t("추천 사유")}</span><span className="text-xs">{recommendation.recommendationReason}</span></div>
            </div>
          ) : (<p className="text-sm text-neutral-600 dark:text-neutral-400">{recommendation.recommendationReason}</p>)}
        </div>
      )}

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500 border-b border-neutral-200 dark:border-neutral-800 text-xs">
              <tr>
                <th className="p-4">{t("공급사")}</th><th className="p-4">{t("품목")}</th><th className="p-4">{t("단가")}</th><th className="p-4">{t("통화")}</th><th className="p-4">{t("MOQ")}</th><th className="p-4">{t("리드타임")}</th><th className="p-4">{t("유효기간")}</th><th className="p-4">{t("상태")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {contracts.length === 0 ? (
                <tr><td colSpan={8} className="p-12 text-center text-neutral-400">{t("등록된 단가 계약이 없습니다.")}</td></tr>
              ) : (
                contracts.map((c) => (
                  <tr key={c.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30">
                    <td className="p-4 font-bold">{c.vendor_name}</td>
                    <td className="p-4">{c.item_name} <span className="text-xs text-neutral-400">({c.item_id})</span></td>
                    <td className="p-4 font-semibold">{formatNum(c.contract_unit_price)}</td>
                    <td className="p-4 text-xs">{c.currency}</td>
                    <td className="p-4 text-xs">{c.moq || 1}</td>
                    <td className="p-4 text-xs">{c.lead_time_days ?? 3}</td>
                    <td className="p-4 text-xs text-neutral-500">{c.valid_from || "-"} ~ {c.valid_to || t("무기한")}</td>
                    <td className="p-4">{renderBadge(contractStatus(c))}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-3xl p-6 max-w-lg w-full shadow-2xl border border-neutral-200 dark:border-neutral-800 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between"><h3 className="font-bold text-lg">{t("단가 계약 등록")}</h3><button type="button" onClick={() => setIsModalOpen(false)}><X className="w-5 h-5" /></button></div>
              <form onSubmit={handleSubmit} className="space-y-3">
                <div><label className="block text-xs font-bold text-neutral-500 mb-1">{t("거래처 선택")} *</label><select value={form.vendor_id} onChange={(e) => setForm({ ...form, vendor_id: e.target.value })} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm"><option value="">{t("거래처 선택")}</option>{serverClients.map((c) => (<option key={c.id} value={c.id}>{c.client_name || c.id}</option>))}</select></div>
                <div className="grid grid-cols-2 gap-2"><div><label className="block text-xs font-bold text-neutral-500 mb-1">{t("품목 ID")} *</label><input type="text" value={form.item_id} onChange={(e) => setForm({ ...form, item_id: e.target.value })} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm" /></div><div><label className="block text-xs font-bold text-neutral-500 mb-1">{t("품목명")}</label><input type="text" value={form.item_name || ""} onChange={(e) => setForm({ ...form, item_name: e.target.value })} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm" /></div></div>
                <div className="grid grid-cols-2 gap-2"><div><label className="block text-xs font-bold text-neutral-500 mb-1">{t("계약 단가")} *</label><input type="number" min={1} value={form.contract_unit_price} onChange={(e) => setForm({ ...form, contract_unit_price: e.target.value })} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm" /></div><div><label className="block text-xs font-bold text-neutral-500 mb-1">{t("통화")}</label><select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm">{ALLOWED_CONTRACT_CURRENCIES.map((cur) => (<option key={cur} value={cur}>{cur}</option>))}</select></div></div>
                <div className="grid grid-cols-2 gap-2"><div><label className="block text-xs font-bold text-neutral-500 mb-1">{t("최소 발주 수량(MOQ)")}</label><input type="number" min={1} value={form.moq || ""} onChange={(e) => setForm({ ...form, moq: e.target.value })} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm" /></div><div><label className="block text-xs font-bold text-neutral-500 mb-1">{t("납기 리드타임(일)")}</label><input type="number" min={0} max={365} value={form.lead_time_days ?? ""} onChange={(e) => setForm({ ...form, lead_time_days: e.target.value })} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm" /></div></div>
                <div className="grid grid-cols-2 gap-2"><div><label className="block text-xs font-bold text-neutral-500 mb-1">{t("유효 시작일")}</label><input type="date" value={form.valid_from || ""} onChange={(e) => setForm({ ...form, valid_from: e.target.value })} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm" /></div><div><label className="block text-xs font-bold text-neutral-500 mb-1">{t("유효 종료일")}</label><input type="date" value={form.valid_to || ""} onChange={(e) => setForm({ ...form, valid_to: e.target.value })} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent text-sm" /></div></div>
                <div className="flex gap-2 justify-end pt-3"><button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 rounded-xl text-sm font-bold bg-neutral-100 dark:bg-neutral-800">{t("취소")}</button><button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl text-sm font-bold bg-blue-600 text-white disabled:opacity-50">{submitting ? t("처리 중...") : t("등록")}</button></div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
