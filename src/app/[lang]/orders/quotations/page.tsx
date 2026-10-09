"use client";

import React, { useState, useEffect } from "react";
import { vatOf } from "@/lib/sales/orderAmounts"; import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { toast } from "sonner";
import { FileText, Plus, Search, Printer, CheckCircle, ArrowRight, X, Trash2, Building, Calendar, DollarSign } from "lucide-react";
import { Quotation, QuotationItem } from "@/types/orders/quotations";
import { collection, query, limit, getDocs, collectionGroup, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import Link from "next/link";
import { useParams } from "next/navigation";
import ModalPortal from "@/components/common/ModalPortal";
import ConvertToContractModal from "@/components/sales/contracts/ConvertToContractModal";
import DocumentCompanyHeader from "@/components/documents/DocumentCompanyHeader";
import { useResolvePrices } from "@/hooks/sales/useClientPriceList";
import { calculateOrderAmounts } from "@/lib/sales/orderAmounts";

export default function QuotationsPage() {
  const params = useParams();
  const lang = (params?.lang as string) || "ko";
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const resolvePrices = useResolvePrices();

  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [masterItems, setMasterItems] = useState<any[]>([]);

  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [selectedQuotation, setSelectedQuotation] = useState<Quotation | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [convertingQuotation, setConvertingQuotation] = useState<Quotation | null>(null);

  // Form State
  const [selectedClientId, setSelectedClientId] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientBizNo, setClientBizNo] = useState("");
  const [clientCeo, setClientCeo] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [deliveryTerms, setDeliveryTerms] = useState("발주일로부터 7일 이내");
  const [paymentTerms, setPaymentTerms] = useState("납품 후 30일 이내 현금");
  const [vatIncluded, setVatIncluded] = useState(false);
  const [memo, setMemo] = useState("");
  const [items, setItems] = useState<Array<{ item_id?: string; item_name: string; spec: string; qty: number; unit_price: number; is_contract?: boolean; remark: string }>>([
    { item_name: "", spec: "", qty: 1, unit_price: 0, remark: "" }
  ]);

  useEffect(() => {
    fetchQuotations();
    fetchMasterData();
  }, [appUser?.company_code]);

  const fetchMasterData = async () => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;
    try {
      // 1. 거래처 목록
      const cSnap = await getDocs(query(collection(db, "Companies", cc, "Clients"), limit(100)));
      setClients(cSnap.docs.map(d => ({ id: d.id, ...d.data() })));

      // 2. 품목 마스터
      const iSnap = await getDocs(query(collectionGroup(db, "Items"), where("company_code", "==", cc), limit(200)));
      setMasterItems(iSnap.docs.filter(d => d.ref.path.includes('/Lists/') && d.data().is_deleted !== true).map(d => ({ id: d.id, ...d.data() })));

    } catch (err) {
      console.error("마스터 데이터 로드 실패:", err);
    }
  };

  const handleSelectClient = (clientId: string) => {
    setSelectedClientId(clientId);
    const client = clients.find(c => c.id === clientId);
    if (client) {
      setClientName(client.client_name || client.name || "");
      setClientBizNo(client.biz_no || client.business_number || "");
      setClientCeo(client.ceo || client.representative || client.contact_person || "");
      setClientPhone(client.phone || client.contact_phone || "");
    }
  };

  const handleSelectItemMaster = async (index: number, itemId: string) => {
    const mItem = masterItems.find(it => it.id === itemId || it.sku === itemId);
    if (!mItem) return;

    // 거래처별 단가표(서버 resolve)가 있으면 우선 적용 — 구매 단가계약(PriceContracts)은 쓰지 않는다
    const hit = selectedClientId ? (await resolvePrices(selectedClientId, [{ item_id: mItem.id }]))[0] : undefined;
    const isContract = hit?.source === "PRICE_LIST";
    const unitPrice = hit?.unit_price || mItem.price || mItem.unit_price || 0;

    setItems(prev => prev.map((it, i) => i !== index ? it : {
      ...it,
      item_id: mItem.id,
      item_name: mItem.name || mItem.item_name || "",
      spec: mItem.spec || mItem.specification || "",
      unit_price: unitPrice,
      is_contract: isContract,
      remark: isContract ? "단가계약 적용" : ""
    }));
    if (isContract) {
      toast.info(`[${mItem.name}] 거래처 우대 계약 단가(${unitPrice.toLocaleString()}원)가 자동 적용되었습니다.`);
    }
  };


  const fetchQuotations = async () => {
    try {
      setLoading(true);
      const res = await apiFetch('/api/trade/quotations');
      const data = await res.json();
      if (data.success) {
        setQuotations(data.quotations || []);
      }
    } catch (err) {
      console.error(err);
      toast.error("견적서 목록을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleAddItem = () => {
    setItems([...items, { item_name: "", spec: "", qty: 1, unit_price: 0, remark: "" }]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems(items.filter((_, idx) => idx !== index));
  };

  const handleItemChange = (index: number, field: string, value: any) => {
    const updated = [...items];
    updated[index] = { ...updated[index], [field]: value };
    setItems(updated);
  };

  // 수주와 같은 공용 금액 함수(절사)를 쓴다 — 견적→수주 전환 금액이 1원도 달라지지 않게
  const calculateTotals = () => {
    try {
      const valid = items.filter(it => Number(it.qty) > 0).map(it => ({ quantity: Number(it.qty), unit_price: Number(it.unit_price) || 0 }));
      const r = calculateOrderAmounts(valid, vatIncluded);
      return { supply: r.total_supply_amount, vat: r.total_vat, total: r.total_amount };
    } catch {
      return { supply: 0, vat: 0, total: 0 };
    }
  };

  const handleCreateQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) {
      toast.error("거래처명을 입력해주세요.");
      return;
    }
    if (items.some(it => !it.item_name.trim() || it.qty <= 0)) {
      toast.error("모든 품목의 이름과 수량을 올바르게 입력해주세요.");
      return;
    }

    try {
      const res = await apiFetch('/api/trade/quotations', {
        method: 'POST',
        body: JSON.stringify({
          client_id: selectedClientId || undefined,
          client_name: clientName,
          client_biz_no: clientBizNo,
          client_ceo: clientCeo,
          client_phone: clientPhone,
          valid_until: validUntil,
          delivery_terms: deliveryTerms,
          payment_terms: paymentTerms,
          vat_included: vatIncluded,
          memo,
          items: items.filter(it => it.item_name?.trim() || Number(it.unit_price) !== 0)
        })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`견적서(${data.quotation_no})가 성공적으로 등록되었습니다.`);
        setIsCreating(false);
        // Reset form
        setClientName("");
        setItems([{ item_name: "", spec: "", qty: 1, unit_price: 0, remark: "" }]);
        fetchQuotations();
      } else {
        toast.error(data.error || "등록 실패");
      }
    } catch (err) {
      console.error(err);
      toast.error("견적서 저장 중 오류가 발생했습니다.");
    }
  };

  const handleConvertToOrder = async (quotation: Quotation) => {
    if (!confirm(`견적서 [${quotation.quotation_no}] 건을 정식 수주로 전환하시겠습니까?`)) return;

    try {
      const res = await apiFetch(`/api/trade/quotations/${quotation.id}/convert-to-order`, {
        method: 'POST'
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`수주 번호 [${data.orderNumber}] 건으로 성공적으로 전환되었습니다!`);
        fetchQuotations();
      } else {
        toast.error(data.error || "수주 전환 실패");
      }
    } catch (err) {
      console.error(err);
      toast.error("수주 전환 중 오류가 발생했습니다.");
    }
  };

  const totals = calculateTotals();
  const filteredQuotations = quotations.filter(q =>
    q.quotation_no?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    q.client_name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <main className="w-full max-w-[96%] mx-auto p-4 md:p-8 flex flex-col min-h-screen">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-3">
            <FileText className="w-8 h-8 text-blue-600" />
            견적서 관리 (Quotation Pipeline)
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm mt-1">
            고객 견적 작성, 리비전 이력 추적 및 1클릭 수주 전환 원스톱 파이프라인
          </p>
        </div>

        <button
          onClick={() => setIsCreating(!isCreating)}
          className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-3.5 rounded-2xl flex items-center gap-2 transition-all shadow-lg shadow-blue-500/20"
        >
          {isCreating ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
          {isCreating ? "작성 취소" : "새 견적서 작성"}
        </button>
      </div>

      {/* New Quotation Form */}
      {isCreating && (
        <form onSubmit={handleCreateQuotation} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 md:p-8 mb-8 shadow-sm">
          <h2 className="text-xl font-bold mb-6 flex items-center gap-2">
            <Building className="w-5 h-5 text-blue-600" />
            신규 견적서 정보 입력
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-xs font-bold text-neutral-500">거래처 선택 / 직접 입력 *</label>
                {clients.length > 0 && (
                  <select
                    value={selectedClientId}
                    onChange={e => handleSelectClient(e.target.value)}
                    className="text-xs bg-neutral-100 dark:bg-neutral-800 rounded px-2 py-0.5 font-semibold text-blue-600 outline-none cursor-pointer"
                  >
                    <option value="">거래처 불러오기 ▾</option>
                    {clients.map(c => (
                      <option key={c.id} value={c.id}>{c.client_name || c.name}</option>
                    ))}
                  </select>
                )}
              </div>
              <input
                type="text"
                required
                value={clientName}
                onChange={e => setClientName(e.target.value)}
                placeholder="(주)고객사 상호"
                className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-500 mb-1">사업자등록번호</label>
              <input
                type="text"
                value={clientBizNo}
                onChange={e => setClientBizNo(e.target.value)}
                placeholder="123-45-67890"
                className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-500 mb-1">대표자명 / 담당자</label>
              <input
                type="text"
                value={clientCeo}
                onChange={e => setClientCeo(e.target.value)}
                placeholder="홍길동 대표"
                className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-500 mb-1">견적 유효기간</label>
              <input
                type="date"
                value={validUntil}
                onChange={e => setValidUntil(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-500 mb-1">납품 조건</label>
              <input
                type="text"
                value={deliveryTerms}
                onChange={e => setDeliveryTerms(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-500 mb-1">결제 조건</label>
              <input
                type="text"
                value={paymentTerms}
                onChange={e => setPaymentTerms(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
              />
            </div>
          </div>

          {/* Items Table */}
          <div className="mb-6">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold">견적 품목 목록 (단가계약 자동 연동)</h3>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vatIncluded}
                    onChange={e => setVatIncluded(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  단가에 부가세 포함
                </label>
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="text-xs bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 px-3 py-1.5 rounded-lg font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> 품목 추가
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-neutral-200 dark:border-neutral-800 rounded-2xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50 dark:bg-neutral-800/50 font-bold border-b border-neutral-200 dark:border-neutral-800">
                  <tr>
                    <th className="p-3">품목 선택 / 품목명 *</th>
                    <th className="p-3">규격 / 사양</th>
                    <th className="p-3 w-20 text-right">수량 *</th>
                    <th className="p-3 w-32 text-right">단가 (원) *</th>
                    <th className="p-3 w-32 text-right">공급가액</th>
                    <th className="p-3 w-28 text-right">부가세</th>
                    <th className="p-3 w-32 text-right">합계</th>
                    <th className="p-3 w-12 text-center">삭제</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {items.map((it, idx) => {
                    const q = Number(it.qty) || 0;
                    const p = Number(it.unit_price) || 0;
                    let supply = q * p;
                    let vat = vatOf(supply);
                    if (vatIncluded) {
                      const tot = q * p;
                      supply = Math.round(tot / 1.1);
                      vat = tot - supply;
                    }
                    const total = supply + vat;

                    return (
                      <tr key={idx}>
                        <td className="p-2">
                          <div className="space-y-1">
                            {masterItems.length > 0 && (
                              <select
                                onChange={e => handleSelectItemMaster(idx, e.target.value)}
                                className="w-full text-[11px] bg-neutral-100 dark:bg-neutral-800 rounded px-1.5 py-0.5 text-neutral-600 dark:text-neutral-300 outline-none cursor-pointer"
                              >
                                <option value="">품목 마스터에서 선택 ▾</option>
                                {masterItems.map(m => (
                                  <option key={m.id} value={m.id}>
                                    {m.name || m.item_name} {m.spec ? `(${m.spec})` : ''}
                                  </option>
                                ))}
                              </select>
                            )}
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                required
                                value={it.item_name}
                                onChange={e => handleItemChange(idx, 'item_name', e.target.value)}
                                placeholder="품목명 직접 입력"
                                className="w-full px-2 py-1 rounded bg-transparent border border-neutral-200 dark:border-neutral-800 font-semibold"
                              />
                              {it.is_contract && (
                                <span className="shrink-0 bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-extrabold px-1.5 py-0.5 rounded">
                                  계약단가
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={it.spec}
                            onChange={e => handleItemChange(idx, 'spec', e.target.value)}
                            placeholder="규격"
                            className="w-full px-2 py-1 rounded bg-transparent border border-neutral-200 dark:border-neutral-800"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="1"
                            value={it.qty}
                            onChange={e => handleItemChange(idx, 'qty', e.target.value)}
                            className="w-full px-2 py-1 rounded bg-transparent border border-neutral-200 dark:border-neutral-800 text-right font-mono"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            value={it.unit_price}
                            onChange={e => handleItemChange(idx, 'unit_price', e.target.value)}
                            className="w-full px-2 py-1 rounded bg-transparent border border-neutral-200 dark:border-neutral-800 text-right font-mono font-bold text-blue-600"
                          />
                        </td>
                        <td className="p-3 text-right font-medium font-mono">{supply.toLocaleString()}원</td>
                        <td className="p-3 text-right text-neutral-500 font-mono">{vat.toLocaleString()}원</td>
                        <td className="p-3 text-right font-bold text-blue-600 font-mono">{total.toLocaleString()}원</td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            className="text-neutral-400 hover:text-red-500 p-1"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals Summary */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-neutral-50 dark:bg-neutral-800/40 p-4 rounded-2xl mb-6">
            <div className="text-xs text-neutral-500">
              * 견적서는 저장 후 언제든 A4 공식 양식으로 출력하거나 1클릭으로 수주 전환할 수 있습니다.
            </div>
            <div className="flex gap-6 text-sm">
              <div>공급가액: <strong className="font-mono">{totals.supply.toLocaleString()}원</strong></div>
              <div>부가세: <strong className="font-mono text-neutral-500">{totals.vat.toLocaleString()}원</strong></div>
              <div className="text-base text-blue-600 font-extrabold">
                총 견적금액: <strong className="font-mono">{totals.total.toLocaleString()}원</strong>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 font-semibold text-sm"
            >
              취소
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md"
            >
              견적서 저장 및 등록
            </button>
          </div>
        </form>
      )}

      {/* Search / Filter Row */}
      <div className="flex gap-4 mb-6 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 shadow-sm">
        <div className="flex-1 relative">
          <Search className="w-5 h-5 text-neutral-400 absolute left-4 top-3.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="견적 번호 또는 거래처명으로 검색..."
            className="w-full pl-12 pr-4 py-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm focus:border-blue-500 outline-none"
          />
        </div>
      </div>

      {/* Quotation Table */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-neutral-500">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="font-semibold">견적서 목록을 불러오는 중...</p>
        </div>
      ) : filteredQuotations.length === 0 ? (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-20 text-center text-neutral-500">
          <FileText className="w-12 h-12 mx-auto mb-4 text-neutral-300" />
          <h4 className="font-bold text-lg mb-1">등록된 견적서가 없습니다</h4>
          <p className="text-sm">새 견적서를 작성하여 영업 파이프라인을 시작해보세요.</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800 text-xs font-bold text-neutral-500 uppercase">
              <tr>
                <th className="p-4">견적 번호</th>
                <th className="p-4">거래처</th>
                <th className="p-4">품목 요약</th>
                <th className="p-4 text-right">견적 총액</th>
                <th className="p-4 text-center">상태</th>
                <th className="p-4 text-center">수주 연동</th>
                <th className="p-4 text-right">작업</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {filteredQuotations.map(q => (
                <tr key={q.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30 transition-all">
                  <td className="p-4 font-mono font-bold text-blue-600">
                    {q.quotation_no} <span className="text-xs text-neutral-400 font-normal">(Rev.{q.revision || 1})</span>
                  </td>
                  <td className="p-4 font-semibold">{q.client_name}</td>
                  <td className="p-4 text-neutral-500 text-xs">
                    {q.items?.[0]?.item_name} {q.items?.length > 1 ? `외 ${q.items.length - 1}건` : ''}
                  </td>
                  <td className="p-4 text-right font-bold font-mono">
                    {q.total_amount?.toLocaleString()}원
                  </td>
                  <td className="p-4 text-center">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                      q.status === 'ACCEPTED' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400' :
                      q.status === 'SENT' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400' :
                      'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                    }`}>
                      {q.status === 'ACCEPTED' ? '수주완료' : q.status === 'SENT' ? '발송완료' : '작성중'}
                    </span>
                  </td>
                  <td className="p-4 text-center">
                    {q.sales_order_no ? (
                      <Link
                        href={`/${lang}/orders/sales-orders`}
                        className="font-mono text-xs bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/30 dark:hover:bg-purple-900/50 text-purple-600 dark:text-purple-400 px-2.5 py-1 rounded-md font-bold transition-all inline-flex items-center gap-1 group shadow-sm"
                        title="수주서 상세 관리로 바로 이동"
                      >
                        {q.sales_order_no}
                        <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                      </Link>
                    ) : (
                      <span className="text-xs text-neutral-400">-</span>
                    )}
                  </td>
                  <td className="p-4 text-right">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => {
                          setSelectedQuotation(q);
                          setIsPrintModalOpen(true);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-bold flex items-center gap-1"
                        title="A4 인쇄"
                      >
                        <Printer className="w-3.5 h-3.5" /> 인쇄
                      </button>
                      {q.status !== 'ACCEPTED' && (q.status as string) !== 'CONVERTED' && (
                        <button
                          onClick={() => handleConvertToOrder(q)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-sm"
                        >
                          <ArrowRight className="w-3.5 h-3.5" /> 수주 전환
                        </button>
                      )}
                      {q.contract_id ? (
                        <Link href={`/${lang}/orders/sales-contracts?id=${q.contract_id}`} className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400 text-xs font-bold flex items-center gap-1">{t('contract.convert.link_contract').replace('{no}', q.contract_no || q.contract_id || '')}</Link>
                      ) : (
                        <button onClick={() => setConvertingQuotation(q)} disabled={q.status === 'REJECTED'} title={q.status === 'REJECTED' ? t('contract.convert.rejected_tooltip') : undefined} className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 shadow-sm">{t('contract.convert.button')}</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {convertingQuotation && (
        <ConvertToContractModal quotation={convertingQuotation} onClose={() => setConvertingQuotation(null)} onSuccess={() => { setConvertingQuotation(null); fetchQuotations(); }} />
      )}

      {/* A4 Printable Quotation Modal */}
      {isPrintModalOpen && selectedQuotation && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto print:p-0 print:bg-white">
          <div className="bg-white text-black w-full max-w-4xl rounded-3xl p-8 shadow-2xl relative print:w-full print:max-w-none print:shadow-none print:p-0">
            {/* Modal Controls (Hidden during print) */}
            <div className="flex justify-between items-center mb-6 pb-4 border-b border-neutral-200 print:hidden">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-blue-600" />
                <h3 className="font-bold text-lg">견적서 A4 표준 출력 미리보기</h3>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => window.print()}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-xl text-sm flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" /> 출력하기 (Print)
                </button>
                <button
                  onClick={() => setIsPrintModalOpen(false)}
                  className="p-2 text-neutral-400 hover:text-black rounded-xl"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            {/* A4 Standard Paper Layout */}
            <div className="border border-neutral-300 p-8 rounded-lg bg-white print:border-none print:p-0">
              <div className="text-center mb-8 border-b-2 border-black pb-4">
                <h1 className="text-3xl font-extrabold tracking-widest uppercase mb-1">견 적 서 (QUOTATION)</h1>
                <p className="text-xs text-neutral-500 font-mono">문서번호: {selectedQuotation.quotation_no} (Rev.{selectedQuotation.revision || 1})</p>
              </div>

              {/* 2-Column Info (Supplier vs Customer) */}
              <div className="grid grid-cols-2 gap-6 mb-6 text-xs">
                <div className="border border-neutral-300 p-3 rounded">
                  <h4 className="font-bold border-b border-neutral-200 pb-1 mb-2 text-blue-900">공급받는자 (귀하)</h4>
                  <p className="font-bold text-sm mb-1">{selectedQuotation.client_name} 귀하</p>
                  <p>사업자번호: {selectedQuotation.client_biz_no || '-'}</p>
                  <p>대표자: {selectedQuotation.client_ceo || '-'}</p>
                  <p>연락처: {selectedQuotation.client_phone || '-'}</p>
                </div>
                <DocumentCompanyHeader
                  appUser={appUser}
                  title={t('공급자 (당사)')}
                  showSeal={true}
                  extraChildren={
                    <>
                      <p>{t('지점')}: {selectedQuotation.branch_id || '본사'}</p>
                      <p>{t('견적일자')}: {new Date(selectedQuotation.created_at?.seconds ? selectedQuotation.created_at.seconds * 1000 : Date.now()).toLocaleDateString(undefined, { timeZone: 'Asia/Seoul' })}</p>
                      <p>{t('유효기간')}: {selectedQuotation.valid_until || '발행일로부터 15일'}</p>
                    </>
                  }
                />
              </div>

              {/* Items Table */}
              <table className="w-full border-collapse border border-neutral-300 text-xs mb-6">
                <thead className="bg-neutral-100 border-b border-neutral-300 font-bold">
                  <tr>
                    <th className="border border-neutral-300 p-2 text-center w-10">No</th>
                    <th className="border border-neutral-300 p-2 text-left">품목명</th>
                    <th className="border border-neutral-300 p-2 text-left">규격 / 사양</th>
                    <th className="border border-neutral-300 p-2 text-right w-16">수량</th>
                    <th className="border border-neutral-300 p-2 text-right w-24">단가</th>
                    <th className="border border-neutral-300 p-2 text-right w-28">공급가액</th>
                    <th className="border border-neutral-300 p-2 text-right w-20">세액</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedQuotation.items?.map((it: QuotationItem, idx: number) => (
                    <tr key={idx}>
                      <td className="border border-neutral-300 p-2 text-center">{idx + 1}</td>
                      <td className="border border-neutral-300 p-2 font-bold">{it.item_name}</td>
                      <td className="border border-neutral-300 p-2 text-neutral-600">{it.spec || '-'}</td>
                      <td className="border border-neutral-300 p-2 text-right">{it.qty?.toLocaleString()}</td>
                      <td className="border border-neutral-300 p-2 text-right font-mono">{it.unit_price?.toLocaleString()}</td>
                      <td className="border border-neutral-300 p-2 text-right font-mono">{it.supply_amount?.toLocaleString()}</td>
                      <td className="border border-neutral-300 p-2 text-right font-mono">{it.vat?.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-neutral-50 font-bold">
                  <tr>
                    <td colSpan={5} className="border border-neutral-300 p-2 text-center">합 계 (VAT 포함)</td>
                    <td colSpan={2} className="border border-neutral-300 p-2 text-right text-base text-blue-900 font-mono">
                      ₩ {selectedQuotation.total_amount?.toLocaleString()} 원
                    </td>
                  </tr>
                </tfoot>
              </table>

              {/* Terms Footer */}
              <div className="border border-neutral-300 p-3 rounded text-xs space-y-1 text-neutral-700">
                <p><strong>· 납품조건:</strong> {selectedQuotation.delivery_terms || '협의'}</p>
                <p><strong>· 결제조건:</strong> {selectedQuotation.payment_terms || '협의'}</p>
                {selectedQuotation.memo && <p><strong>· 특기사항:</strong> {selectedQuotation.memo}</p>}
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </main>
  );
}
