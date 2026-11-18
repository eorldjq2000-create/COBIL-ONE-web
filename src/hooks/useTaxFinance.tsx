"use client";

import React, { useState, useEffect, useCallback } from "react";
import { vatOf } from "@/lib/sales/orderAmounts";
import { useAuth } from "@/contexts/AuthContext";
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
import { v2AuthFetch } from "@/lib/v2/authFetch";

export type { TaxInvoice, CardTransaction };

export function useTaxFinance() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [activeTab, setActiveTab] = useState<'vat' | 'scraping'>('vat');
  const [isScraping, setIsScraping] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isManualCardModalOpen, setIsManualCardModalOpen] = useState(false);
  const [invoiceType, setInvoiceType] = useState<"매출" | "매입">("매출");
  const [client, setClient] = useState("");
  const [supplyAmount, setSupplyAmount] = useState<number | "">("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [clients, setClients] = useState<{ id: string; client_name: string }[]>([]);

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;
    v2AuthFetch('/api/v2/r/parties?limit=100', { headers: { 'x-company-id': cc } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.rows && Array.isArray(data.rows)) {
          setClients(data.rows.map((d: any) => ({ id: d.id, client_name: d.legal_name || d.trade_name || d.name || '' })));
        } else {
          getDocs(query(collection(db, "Companies", cc, "Clients"), limit(100)))
            .then((snap) => setClients(snap.docs.map((d) => ({ id: d.id, client_name: d.data().client_name || "" }))))
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, [appUser?.company_code]);

  const { isPopbillEnabled, isCodefCardEnabled } = useApiConfigState(appUser?.company_code ?? undefined);
  const { taxInvoices, cardLogs, loading } = useTaxSubscriptions(appUser?.company_code ?? undefined);
  const providerStatus = useTaxProviderStatus(appUser?.company_code ?? undefined);
  const [autoIssueId, setAutoIssueId] = useState(null as string | null);
  const clearAutoIssue = useCallback(function clearAutoIssueId() { setAutoIssueId(null); }, []);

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

      const response = await v2AuthFetch('/api/v2/finance/tax-invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-company-id': appUser.company_code,
          'Idempotency-Key': typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `tax-${Date.now()}`,
        },
        body: JSON.stringify({
          action: 'SAVE',
          issue_date: dateStr,
          supplier_party_id: resolvedClientId || appUser.company_code,
          customer_party_id: resolvedClientId || appUser.company_code,
          tax_code_id: '00000000-0000-0000-0000-000000000000',
          vat_direction: invoiceType === '매출' ? 'SALES' : 'PURCHASE',
          vat_tax_type: 'TAXABLE',
          lines: [{ description: resolvedClientName || '세금계산서', quantity: '1', unit_price_krw: String(sup) }],
          type: invoiceType,
          client: resolvedClientName,
          client_id: resolvedClientId || (invoiceType === '매입' ? client.trim() : undefined),
          supply_amount: sup,
          tax_amount: tax,
          date: dateStr,
          app_no: '',
        }),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.error) throw new Error(result.error || 'Failed to create tax invoice');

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
      toast.error(t('카드 스크래핑 자동 연동 기능이 준비 중입니다. 수동 등록을 이용해 주세요.'), {
        duration: 5000,
        action: { label: t('법인카드 수동 등록하기'), onClick: () => handleOpenCardManual() },
      });
    } finally {
      setIsScraping(false);
    }
  };

  const handleOpenCardManual = () => { setIsManualCardModalOpen(true); };
  const counted = taxInvoices.filter((inv) => invoiceBadge(inv).isLedgerCounted);
  const salesTax = counted.filter(i => i.type === '매출').reduce((acc, curr) => acc + curr.tax_amount, 0);
  const purchaseTax = counted.filter(i => i.type === '매입').reduce((acc, curr) => acc + curr.tax_amount, 0);
  const estimatedVatPayable = salesTax - purchaseTax;

  return {
    activeTab, setActiveTab, taxInvoices, cardLogs, loading, isScraping,
    isModalOpen, setIsModalOpen, isManualCardModalOpen, setIsManualCardModalOpen,
    isPopbillEnabled, isCodefCardEnabled, invoiceType, setInvoiceType,
    client, setClient, supplyAmount, setSupplyAmount, isSubmitting,
    handleCreateTaxInvoice, handleRunScraping, handleOpenCardManual,
    salesTax, purchaseTax, estimatedVatPayable, clients, providerStatus,
    autoIssueId, clearAutoIssue,
  };
}
