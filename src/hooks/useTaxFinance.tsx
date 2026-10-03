"use client";

import React, { useState, useEffect } from "react";
import { vatOf } from "@/lib/sales/orderAmounts"; import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "react-hot-toast";
import { toKstDateString } from "@/lib/kst";
import { db } from "@/lib/firebase";
import { collection, query, limit, getDocs, doc, getDoc } from "firebase/firestore";
import { TaxInvoice, CardTransaction } from "./tax-finance/types";
import { useApiConfigState } from "./tax-finance/useApiConfigState";
import { useTaxSubscriptions } from "./tax-finance/useTaxSubscriptions";

export type { TaxInvoice, CardTransaction };

export function useTaxFinance() {
  const { t } = useLanguage();
  const { appUser } = useAuth();

  const [activeTab, setActiveTab] = useState<'vat' | 'scraping'>('vat');
  const [isScraping, setIsScraping] = useState(false);

  // 모달 상태
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isManualCardModalOpen, setIsManualCardModalOpen] = useState(false);
  const [invoiceType, setInvoiceType] = useState<"매출" | "매입">("매출");
  const [client, setClient] = useState("");
  const [supplyAmount, setSupplyAmount] = useState<number | "">("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [clients, setClients] = useState<{ id: string; client_name: string }[]>([]);

  useEffect(() => {
    if (!appUser?.company_code) return;
    getDocs(query(collection(db, "Companies", appUser.company_code, "Clients"), limit(100)))
      .then((snap) => {
        setClients(snap.docs.map((d) => ({ id: d.id, client_name: d.data().client_name || "" })));
      })
      .catch((err) => console.error("Failed to load clients:", err));
  }, [appUser?.company_code]);

  // 0. 글로벌 & 테넌트 API 연동 상태
  const { isPopbillEnabled, isCodefCardEnabled } = useApiConfigState(appUser?.company_code ?? undefined);

  // 1 & 2. Firestore 실시간 구독 (TaxInvoices & CardTransactions)
  const { taxInvoices, cardLogs, loading } = useTaxSubscriptions(appUser?.company_code ?? undefined);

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
      const tax = vatOf(sup);
      const dateStr = toKstDateString();

      let resolvedClientId: string | undefined = undefined;
      let resolvedClientName = client.trim();

      if (invoiceType === '매입') {
        const matched = clients.find((c) => c.id === client.trim() || c.client_name === client.trim());
        if (matched) {
          resolvedClientId = matched.id;
          resolvedClientName = matched.client_name;
        } else {
          try {
            const snap = await getDoc(doc(db, "Companies", appUser.company_code, "Clients", client.trim()));
            if (snap.exists()) {
              resolvedClientId = snap.id;
              resolvedClientName = snap.data()?.client_name || client.trim();
            }
          } catch {}
        }
      }

      const response = await fetch('/api/finance/tax', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cc: appUser.company_code,
          type: invoiceType,
          client: resolvedClientName,
          client_id: resolvedClientId || (invoiceType === '매입' ? client.trim() : undefined),
          supply_amount: sup,
          tax_amount: tax,
          date: dateStr,
          app_no: ''
        })
      });

      const result = await response.json();
      if (!response.ok || result.error) {
        throw new Error(result.error || 'Failed to create tax invoice');
      }

      toast.success('전자세금계산서 발행 연동 준비 중 — 발행 대기로 저장되었습니다.');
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
      const idempotencyKey = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `sync-${Date.now()}`;
      const res = await fetch('/api/finance/cards/codef/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idempotencyKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error || data.status === 'ERROR') {
        throw new Error(data.message || data.error || 'Scraping failed');
      }
      if (data.status === 'PARTIAL') {
        toast(`${t('일부 카드사 동기화 완료')} (${t('신규')} ${data.written ?? 0}${t('건')})`, { icon: '⚠️' });
        return;
      }
      toast.success(t('카드 승인내역 동기화 완료'));
    } catch (error) {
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
    } finally {
      setIsScraping(false);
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
    estimatedVatPayable,
    clients
  };
}
