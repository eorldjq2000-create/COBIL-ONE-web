"use client";

import React, { useState, useEffect, useCallback } from "react";
import { vatOf } from "@/lib/sales/orderAmounts"; import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { toKstDateString } from "@/lib/kst";
import { db } from "@/lib/firebase";
import { collection, query, limit, getDocs, doc, getDoc } from "firebase/firestore";
import { TaxInvoice, CardTransaction } from "./tax-finance/types";
import { useApiConfigState } from "./tax-finance/useApiConfigState";
import { useTaxSubscriptions } from "./tax-finance/useTaxSubscriptions";
import { useTaxProviderStatus } from "./tax-finance/useTaxProviderStatus";
import { invoiceBadge } from "@/lib/finance/taxInvoice/issueFlow/invoiceBadge";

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
  const providerStatus = useTaxProviderStatus(appUser?.company_code ?? undefined);
  const [autoIssueId, setAutoIssueId] = useState(null as string | null);
  const clearAutoIssue = useCallback(function clearAutoIssueId() { setAutoIssueId(null); }, []);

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

      // 자동 발행이 연결돼 있으면 저장 직후 발행 창을 연다(실제 결과는 발행 응답으로만 안내)
      if (providerStatus.configured && invoiceType === '매출' && typeof result.id === 'string') {
        setAutoIssueId(result.id);
        toast.success(t('대장에 저장되었습니다. 공급받는자 정보를 입력해 발행하세요.'));
      } else {
        toast.success(t('대장에 저장되었습니다(국세청 미전송). 자동 발행이 연결되지 않아 홈택스에서 직접 발행해 주세요.'));
      }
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
        toast.warning(`${t('일부 카드사 동기화 완료')} (${t('신규')} ${data.written ?? 0}${t('건')})`);
        return;
      }
      toast.success(t('카드 승인내역 동기화 완료'));
    } catch (error) {
      toast.error(t('스크래핑 연동 중 오류가 발생했습니다.'), {
        duration: 5000,
        action: {
          label: t('법인카드 수동 등록하기'),
          onClick: () => handleOpenCardManual(),
        },
      });
    } finally {
      setIsScraping(false);
    }
  };

  const handleOpenCardManual = () => {
    setIsManualCardModalOpen(true);
  };

  // 발행취소·시험 발행은 부가세 집계에서 뺀다(displayState.isLedgerCounted)
  const counted = taxInvoices.filter((inv) => invoiceBadge(inv).isLedgerCounted);
  const salesTax = counted.filter(i => i.type === '매출').reduce((acc, curr) => acc + curr.tax_amount, 0);
  const purchaseTax = counted.filter(i => i.type === '매입').reduce((acc, curr) => acc + curr.tax_amount, 0);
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
    clients,
    providerStatus,
    autoIssueId,
    clearAutoIssue,
  };
}
