"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { useResolvePrices } from "@/hooks/sales/useClientPriceList";
import { calculateOrderAmounts } from "@/lib/sales/orderAmounts";
import type { QuotationClient, QuotationMasterItem } from "./useQuotations";

export interface QuotationFormItem {
  item_id?: string;
  item_name: string;
  spec: string;
  qty: number;
  unit_price: number;
  is_contract?: boolean;
  remark: string;
}

export interface QuotationHeader {
  clientId: string;
  clientName: string;
  clientBizNo: string;
  clientCeo: string;
  clientPhone: string;
  validUntil: string;
  deliveryTerms: string;
  paymentTerms: string;
  vatIncluded: boolean;
  memo: string;
}

const emptyItem = (): QuotationFormItem => ({ item_name: "", spec: "", qty: 1, unit_price: 0, remark: "" });

const initialHeader = (): QuotationHeader => ({
  clientId: "", clientName: "", clientBizNo: "", clientCeo: "", clientPhone: "", validUntil: "",
  deliveryTerms: "발주일로부터 7일 이내", paymentTerms: "납품 후 30일 이내 현금", vatIncluded: false, memo: "",
});

/** 새 견적서 입력 상태와 저장. 금액은 수주와 같은 공용 함수(절사)로 계산해 견적→수주 금액이 같게 한다. */
export function useQuotationForm(clients: QuotationClient[], masterItems: QuotationMasterItem[], onSaved: () => void) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const resolvePrices = useResolvePrices();
  const [header, setHeader] = useState<QuotationHeader>(initialHeader);
  const [items, setItems] = useState<QuotationFormItem[]>([emptyItem()]);
  const [saving, setSaving] = useState(false);

  const setField = <K extends keyof QuotationHeader>(key: K, value: QuotationHeader[K]) =>
    setHeader(prev => ({ ...prev, [key]: value }));

  const selectClient = (clientId: string) => {
    const client = clients.find(c => c.id === clientId);
    setHeader(prev => !client ? { ...prev, clientId } : {
      ...prev,
      clientId,
      clientName: client.client_name || client.name || "",
      clientBizNo: client.biz_no || client.business_number || "",
      clientCeo: client.ceo || client.representative || client.contact_person || "",
      clientPhone: client.phone || client.contact_phone || "",
    });
  };

  const selectMasterItem = async (index: number, itemId: string) => {
    const m = masterItems.find(it => it.id === itemId || it.sku === itemId);
    if (!m) return;
    // 거래처별 단가표(서버 resolve)가 있으면 우선 적용 — 구매 단가계약(PriceContracts)은 쓰지 않는다
    const hit = header.clientId ? (await resolvePrices(header.clientId, [{ item_id: m.id }]))[0] : undefined;
    const isContract = hit?.source === "PRICE_LIST";
    const unitPrice = hit?.unit_price || m.price || m.unit_price || 0;
    setItems(prev => prev.map((it, i) => i !== index ? it : {
      ...it, item_id: m.id, item_name: m.name || m.item_name || "", spec: m.spec || m.specification || "",
      unit_price: unitPrice, is_contract: isContract, remark: isContract ? "단가계약 적용" : "",
    }));
    if (isContract) {
      toast.info(t("[{name}] 거래처 우대 계약 단가({price}원)가 자동 적용되었습니다.")
        .replace("{name}", m.name || m.item_name || "").replace("{price}", unitPrice.toLocaleString()));
    }
  };

  const addItem = () => setItems(prev => [...prev, emptyItem()]);
  const removeItem = (index: number) => setItems(prev => prev.length <= 1 ? prev : prev.filter((_, i) => i !== index));
  const changeItem = (index: number, field: keyof QuotationFormItem, value: string) =>
    setItems(prev => prev.map((it, i) => i !== index ? it : {
      ...it, [field]: field === "qty" || field === "unit_price" ? Number(value) : value,
    }));

  const totals = (() => {
    try {
      const valid = items.filter(it => Number(it.qty) > 0).map(it => ({ quantity: Number(it.qty), unit_price: Number(it.unit_price) || 0 }));
      const r = calculateOrderAmounts(valid, header.vatIncluded);
      return { supply: r.total_supply_amount, vat: r.total_vat, total: r.total_amount };
    } catch {
      return { supply: 0, vat: 0, total: 0 };
    }
  })();

  const reset = () => { setHeader(initialHeader()); setItems([emptyItem()]); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!header.clientName.trim()) { toast.error(t("거래처명을 입력해주세요.")); return; }
    if (items.some(it => !it.item_name.trim() || it.qty <= 0)) {
      toast.error(t("모든 품목의 이름과 수량을 올바르게 입력해주세요."));
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch("/api/trade/quotations", {
        method: "POST",
        body: JSON.stringify({
          client_id: header.clientId || undefined,
          client_name: header.clientName,
          client_biz_no: header.clientBizNo,
          client_ceo: header.clientCeo,
          client_phone: header.clientPhone,
          valid_until: header.validUntil,
          delivery_terms: header.deliveryTerms,
          payment_terms: header.paymentTerms,
          vat_included: header.vatIncluded,
          memo: header.memo,
          items: items.filter(it => it.item_name?.trim() || Number(it.unit_price) !== 0),
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(t("견적서({no})가 성공적으로 등록되었습니다.").replace("{no}", data.quotation_no));
        reset();
        onSaved();
      } else {
        toast.error(data.error || t("등록 실패"));
      }
    } catch (err) {
      console.error(err);
      toast.error(t("견적서 저장 중 오류가 발생했습니다."));
    } finally {
      setSaving(false);
    }
  };

  return { header, setField, selectClient, items, selectMasterItem, addItem, removeItem, changeItem, totals, submit, saving };
}

export type QuotationFormState = ReturnType<typeof useQuotationForm>;
