"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy, addDoc, serverTimestamp } from "firebase/firestore";
import { safeOnSnapshot } from "@/utils/firestoreUtils";
import { toast } from "react-hot-toast";

export interface TaxInvoice {
  id: string;
  date: string;
  type: string;
  client: string;
  supply_amount: number;
  tax_amount: number;
  status: string;
  app_no: string;
}

export interface CardTransaction {
  id: string;
  card_no: string;
  approved_at: string;
  merchant_name: string;
  amount: number;
  deductibleStatus?: 'DEDUCTIBLE' | 'NON_DEDUCTIBLE';
  categoryRecommendation?: string;
}

export function useTaxFinance() {
  const { t } = useLanguage();
  const { appUser } = useAuth();

  const [activeTab, setActiveTab] = useState<'vat' | 'scraping'>('vat');
  const [taxInvoices, setTaxInvoices] = useState<TaxInvoice[]>([]);
  const [cardLogs, setCardLogs] = useState<CardTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [isScraping, setIsScraping] = useState(false);

  // 모달 상태
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isManualCardModalOpen, setIsManualCardModalOpen] = useState(false);
  const [invoiceType, setInvoiceType] = useState<"매출" | "매입">("매출");
  const [client, setClient] = useState("");
  const [supplyAmount, setSupplyAmount] = useState<number | "">("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 글로벌 & 테넌트 API 연동 상태
  const [isPopbillEnabled, setIsPopbillEnabled] = useState(false);
  const [isCodefCardEnabled, setIsCodefCardEnabled] = useState(false);

  // 0. API 글로벌/테넌트 상태 구독 (Fallback 구조)
  useEffect(() => {
    let globalUnsub = () => {};
    let tenantUnsub = () => {};

    import("firebase/firestore").then(({ doc, onSnapshot }) => {
      let globalPopbill = false;
      let globalCodef = false;

      // 1. 글로벌 설정 감시
      globalUnsub = safeOnSnapshot(doc(db, "system_config", "global_apis"), (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          globalPopbill = data.tax_invoice_enabled ?? false;
          globalCodef = data.card_enabled ?? false;
          setIsPopbillEnabled(globalPopbill);
          setIsCodefCardEnabled(globalCodef);
        }
      }, "Global APIs Config");

      // 2. 테넌트(회사)별 설정 감시 (있으면 글로벌 설정 덮어쓰기)
      if (appUser?.company_code) {
        tenantUnsub = safeOnSnapshot(doc(db, "Companies", appUser.company_code, "config", "apis"), (snapshot) => {
          if (snapshot.exists()) {
            const data = snapshot.data();
            // 테넌트 설정이 우선 (만약 값이 없다면 글로벌 Fallback)
            setIsPopbillEnabled(data.tax_invoice_enabled ?? globalPopbill);
            setIsCodefCardEnabled(data.card_enabled ?? globalCodef);
          } else {
            // 테넌트 설정 문서가 아예 없으면 글로벌 설정 따름
            setIsPopbillEnabled(globalPopbill);
            setIsCodefCardEnabled(globalCodef);
          }
        }, "Tenant APIs Config");
      }
    });

    return () => {
      globalUnsub();
      tenantUnsub();
    };
  }, [appUser?.company_code]);

  // 1. TaxInvoices 실시간 구독
  useEffect(() => {
    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }
    const q = query(
      collection(db, "Companies", appUser.company_code, "TaxInvoices"),
      orderBy("created_at", "desc")
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(d => ({ id: d.id, ...d.data() as TaxInvoice }));
      setTaxInvoices(docs);
      setLoading(false);
    }, (err) => {
      console.error("TaxInvoices sync error:", err);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [appUser?.company_code]);

  // 2. CardTransactions 실시간 구독
  useEffect(() => {
    if (!appUser?.company_code) return;
    const q = query(
      collection(db, "Companies", appUser.company_code, "CardTransactions"),
      orderBy("created_at", "desc")
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(d => {
        const data = d.data();
        const merchant = data.merchant_name || "";
        const isDeductible = !merchant.includes("스타벅스") && !merchant.includes("김밥천국");
        return {
          id: d.id,
          card_no: data.card_no || "9401-****-****-0000",
          approved_at: data.approved_at || new Date().toISOString().replace("T", " ").substring(0, 19),
          merchant_name: merchant || "일반 가맹점",
          amount: Number(data.amount || 0),
          deductibleStatus: isDeductible ? 'DEDUCTIBLE' : 'NON_DEDUCTIBLE',
          categoryRecommendation: isDeductible ? '복리후생비(손금인정)' : '사적경비(불공제 대상)'
        } as CardTransaction;
      });
      setCardLogs(docs);
    }, (err) => console.error("CardTransactions sync error:", err));

    return () => unsubscribe();
  }, [appUser?.company_code]);

  // 세금계산서 발급 등록
  const handleCreateTaxInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser?.company_code || !client.trim() || !supplyAmount || Number(supplyAmount) <= 0) {
      toast.error(t('거래처명과 공가액을 입력해 주세요.'));
      return;
    }

    setIsSubmitting(true);
    try {
      const sup = Number(supplyAmount);
      const tax = Math.round(sup * 0.1);
      const dateStr = new Date().toISOString().split("T")[0];
      const appNo = `${dateStr.replace(/-/g, "")}-410000${Math.floor(Math.random()*900+100)}`;

      const response = await fetch('/api/finance/tax', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cc: appUser.company_code,
          type: invoiceType,
          client: client.trim(),
          supply_amount: sup,
          tax_amount: tax,
          date: dateStr,
          app_no: appNo
        })
      });

      const result = await response.json();
      if (!response.ok || result.error) {
        throw new Error(result.error || 'Failed to create tax invoice');
      }

      toast.success(t('전자세금계산서가 승인 발급되었습니다.'));
      setClient("");
      setSupplyAmount("");
      setIsModalOpen(false);
    } catch (err: any) {
      console.error("Failed to add tax invoice:", err);
      toast.error(t('세금계산서 발급 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRunScraping = async () => {
    setIsScraping(true);
    try {
      // 향후 실제 API 호출 로직으로 교체될 부분 (현재는 고의로 에러 발생 시뮬레이션)
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // 임시로 무조건 에러를 뿜어서 수동 유도 팝업을 테스트하도록 함
      throw new Error("Scraping API not fully implemented yet");
      
      // setIsScraping(false);
      // toast.success(t('국세청 Hometax & 카드사 수집이 완료되었습니다.'));
    } catch (error) {
      setIsScraping(false);
      toast((toastInstance) => (
        <div className="flex flex-col gap-3">
          <p className="font-bold text-sm">{t('스크래핑 연동 중 오류가 발생했습니다.')}</p>
          <button 
            onClick={() => {
              toast.dismiss(toastInstance.id);
              handleOpenCardManual();
            }}
            className="px-3 py-2 bg-neutral-900 text-white rounded-lg text-xs font-bold w-full"
          >
            {t('법인카드 수동 등록하기')}
          </button>
        </div>
      ), { duration: 5000, icon: '⚠️' });
    }
  };

  const handleOpenCardManual = () => {
    setIsManualCardModalOpen(true);
  };

  const salesTax = taxInvoices.filter(i => i.type === '매출').reduce((acc, curr) => acc + curr.tax_amount, 0);
  const purchaseTax = taxInvoices.filter(i => i.type === '매입').reduce((acc, curr) => acc + curr.tax_amount, 0);
  const estimatedVatPayable = salesTax - purchaseTax;

  return {
    activeTab,
    setActiveTab,
    taxInvoices,
    cardLogs,
    loading,
    isScraping,
    isModalOpen,
    setIsModalOpen,
    isManualCardModalOpen,
    setIsManualCardModalOpen,
    isPopbillEnabled,
    isCodefCardEnabled,
    invoiceType,
    setInvoiceType,
    client,
    setClient,
    supplyAmount,
    setSupplyAmount,
    isSubmitting,
    handleCreateTaxInvoice,
    handleRunScraping,
    handleOpenCardManual,
    salesTax,
    purchaseTax,
    estimatedVatPayable
  };
}
