"use client";

import { useState, useEffect } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy, limit } from "firebase/firestore";
import { toast } from "react-hot-toast";
import { useApiClient } from "@/lib/apiClient";

export interface CashFlow {
  id: string;
  date: string;
  type: "IN" | "OUT";
  amount: number;
  category: string;
  memo: string;
  created_at?: unknown;
}

export interface TreasuryBalanceResult {
  initialBalance: number;
  currentBalance: number;
  openingBalanceMissing: boolean;
}

export function calculateTreasuryBalance(
  openingBalance: number | null,
  totalIn: number,
  totalOut: number
): TreasuryBalanceResult {
  const openingBalanceMissing = openingBalance === null;
  const initialBalance = openingBalance ?? 0;
  const currentBalance = initialBalance + totalIn - totalOut;
  return {
    initialBalance,
    currentBalance,
    openingBalanceMissing,
  };
}

export function useTreasuryFlows() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();

  const [flows, setFlows] = useState<CashFlow[]>([]);
  const [flowsLoading, setFlowsLoading] = useState(true);
  const [openingBalance, setOpeningBalance] = useState<number | null>(null);
  const [openingLoaded, setOpeningLoaded] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [flowType, setFlowType] = useState<"IN" | "OUT">("IN");
  const [amount, setAmount] = useState<number | "">("");
  const [category, setCategory] = useState("매출 수금");
  const [memo, setMemo] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!appUser?.company_code) {
      setFlowsLoading(false);
      return;
    }
    const q = query(
      collection(db, "Companies", appUser.company_code, "CashFlows"),
      orderBy("created_at", "desc"),
      limit(200)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const docs = snapshot.docs.map((d) => ({ ...(d.data() as CashFlow), id: d.id }));
        setFlows(docs);
        setFlowsLoading(false);
      },
      (err) => {
        console.error("CashFlows sync error:", err);
        setFlowsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [appUser?.company_code]);

  useEffect(() => {
    if (!appUser?.company_code) {
      setOpeningLoaded(true);
      return;
    }
    let active = true;
    apiFetch('/api/finance/cash-flows?summary=opening')
      .then(async (res) => {
        if (!active) return;
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as { openingBalance?: number | null } | null;
          if (active && data && typeof data.openingBalance === 'number') {
            setOpeningBalance(data.openingBalance);
          } else if (active) {
            setOpeningBalance(null);
          }
        } else if (active) {
          setOpeningBalance(null);
        }
      })
      .catch((err) => {
        console.error("Failed to fetch opening balance:", err);
        if (active) setOpeningBalance(null);
      })
      .finally(() => {
        if (active) setOpeningLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [appUser?.company_code, apiFetch]);

  const totalIn = flows.filter((f) => f.type === "IN").reduce((acc, curr) => acc + (curr.amount || 0), 0);
  const totalOut = flows.filter((f) => f.type === "OUT").reduce((acc, curr) => acc + (curr.amount || 0), 0);

  const { initialBalance, currentBalance, openingBalanceMissing } = calculateTreasuryBalance(
    openingBalance,
    totalIn,
    totalOut
  );

  const handleCreateCashFlow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser?.company_code || !amount || Number(amount) <= 0) {
      toast.error(t('올바른 금액을 입력해 주세요.'));
      return;
    }
    setIsSubmitting(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      const res = await apiFetch('/api/finance/cash-flows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: flowType,
          amount: Number(amount),
          category: category.trim() || (flowType === "IN" ? "매출 수금" : "일반 지출"),
          memo: memo.trim(),
          idempotencyKey,
        }),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errData?.error || 'Failed to save cash flow');
      }

      toast.success(t('자금 수지 내역이 저장되었습니다.'));
      setAmount("");
      setMemo("");
      setIsModalOpen(false);
    } catch (err: unknown) {
      console.error("Failed to commit cash flow:", err);
      toast.error(t('자금 내역 저장 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    flows,
    loading: flowsLoading || !openingLoaded,
    totalIn,
    totalOut,
    initialBalance,
    currentBalance,
    openingBalanceMissing,
    isModalOpen,
    setIsModalOpen,
    flowType,
    setFlowType,
    amount,
    setAmount,
    category,
    setCategory,
    memo,
    setMemo,
    isSubmitting,
    handleCreateCashFlow,
  };
}
