"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { collection, query, limit, getDocs, collectionGroup, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import type { Quotation } from "@/types/orders/quotations";

export interface QuotationClient {
  id: string;
  client_name?: string;
  name?: string;
  biz_no?: string;
  business_number?: string;
  ceo?: string;
  representative?: string;
  contact_person?: string;
  phone?: string;
  contact_phone?: string;
}

export interface QuotationMasterItem {
  id: string;
  sku?: string;
  name?: string;
  item_name?: string;
  spec?: string;
  specification?: string;
  price?: number;
  unit_price?: number;
}

/** 견적서 목록·거래처·품목 마스터 로드와 수주 전환을 담당한다. 상태 변경은 모두 /api 를 거친다. */
export function useQuotations() {
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const company_code = appUser?.company_code;

  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [clients, setClients] = useState<QuotationClient[]>([]);
  const [masterItems, setMasterItems] = useState<QuotationMasterItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchQuotations = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch("/api/trade/quotations");
      const data = await res.json();
      if (data.success) setQuotations(data.quotations || []);
    } catch (err) {
      console.error(err);
      toast.error(tRef.current("견적서 목록을 불러오지 못했습니다."));
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  const fetchMasterData = useCallback(async () => {
    if (!company_code) return;
    try {
      const cSnap = await getDocs(query(collection(db, "Companies", company_code, "Clients"), limit(100)));
      setClients(cSnap.docs.map(d => ({ id: d.id, ...d.data() })));
      const iSnap = await getDocs(query(collectionGroup(db, "Items"), where("company_code", "==", company_code), limit(200)));
      setMasterItems(
        iSnap.docs
          .filter(d => d.ref.path.includes("/Lists/") && d.data().is_deleted !== true)
          .map(d => ({ id: d.id, ...d.data() }))
      );
    } catch (err) {
      console.error("마스터 데이터 로드 실패:", err);
    }
  }, [company_code]);

  useEffect(() => {
    if (!company_code) return;
    fetchQuotations();
    fetchMasterData();
  }, [company_code, fetchQuotations, fetchMasterData]);

  const convertToOrder = useCallback(async (quotation: Quotation) => {
    if (!confirm(t("견적서 [{no}] 건을 정식 수주로 전환하시겠습니까?").replace("{no}", quotation.quotation_no))) return;
    try {
      const res = await apiFetch(`/api/trade/quotations/${quotation.id}/convert-to-order`, { method: "POST" });
      const data = await res.json();
      if (data.success) {
        toast.success(t("수주 번호 [{no}] 건으로 성공적으로 전환되었습니다!").replace("{no}", data.orderNumber));
        fetchQuotations();
      } else {
        toast.error(data.error || t("수주 전환 실패"));
      }
    } catch (err) {
      console.error(err);
      toast.error(t("수주 전환 중 오류가 발생했습니다."));
    }
  }, [apiFetch, fetchQuotations, t]);

  return { quotations, clients, masterItems, loading, fetchQuotations, convertToOrder };
}
