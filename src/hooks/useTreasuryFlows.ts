"use client";

import { useState, useEffect, useCallback } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { collection, query, onSnapshot, orderBy, limit } from "firebase/firestore";
import { toast } from "sonner";
import { v2AuthFetch } from "@/lib/v2/authFetch";

export interface CashFlow {
  id: string; date: string; type: "IN" | "OUT"; amount: number; category: string; memo: string; created_at?: unknown;
}
export interface TreasuryBalanceResult {
  initialBalance: number; currentBalance: number; openingBalanceMissing: boolean;
}

export function calculateTreasuryBalance(openingBalance: number | null, totalIn: number, totalOut: number): TreasuryBalanceResult {
  const openingBalanceMissing = openingBalance === null;
  const initialBalance = openingBalance ?? 0;
  return { initialBalance, currentBalance: initialBalance + totalIn - totalOut, openingBalanceMissing };
}

export function useTreasuryFlows() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [flows, setFlows] = useState<CashFlow[]>([]);
  const [flowsLoading, setFlowsLoading] = useState(true);
  const [openingBalance, setOpeningBalance] = useState<number | null>(null);
  const [openingLoaded, setOpeningLoaded] = useState(false);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [flowType, setFlowType] = useState<"IN" | "OUT">("IN");
  const [amount, setAmount] = useState<number | "">("");
  const [category, setCategory] = useState("매출 수금");
  const [memo, setMemo] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const company_code = appUser?.company_code ?? '';

  const loadV2Plan = useCallback(async () => {
    if (!company_code) return false;
    try {
      const res = await v2AuthFetch('/api/v2/finance/treasury?kind=PLAN', {
        headers: { 'Content-Type': 'application/json', 'x-company-id': company_code },
      });
      if (res.ok) {
        const json = await res.json();
        if (json.plan?.id) setActivePlanId(json.plan.id);
        if (Array.isArray(json.items) && json.items.length > 0) {
          const mapped: CashFlow[] = json.items.map((it: any) => ({
            id: it.id, date: it.flow_date, type: it.direction as 'IN' | 'OUT',
            amount: Number(it.amount_krw || 0), category: it.source_type || (it.direction === 'IN' ? '매출 수금' : '일반 지출'),
            memo: it.certainty || '', created_at: it.flow_date,
          }));
          setFlows(mapped);
          setFlowsLoading(false);
          return true;
        }
      }
    } catch { /* fallback */ }
    return false;
  }, [company_code]);

  useEffect(() => {
    if (!company_code) { setFlowsLoading(false); return; }
    let unsub: (() => void) | undefined;
    loadV2Plan().then((loaded) => {
      if (loaded || isLocalInstallMode() || !db) {
        setFlowsLoading(false);
        return;
      }
      const q = query(collection(db, "Companies", company_code, "CashFlows"), orderBy("created_at", "desc"), limit(200));
      unsub = onSnapshot(q, (snap) => {
        setFlows(snap.docs.map((d) => ({ ...(d.data() as CashFlow), id: d.id })));
        setFlowsLoading(false);
      }, () => setFlowsLoading(false));
    });
    return () => unsub?.();
  }, [company_code, loadV2Plan]);

  useEffect(() => {
    if (!company_code) { setOpeningLoaded(true); return; }
    let active = true;
    (async () => {
      try {
        const res = await v2AuthFetch('/api/v2/finance/treasury?kind=SUMMARY', {
          headers: { 'Content-Type': 'application/json', 'x-company-id': company_code },
        });
        if (res.ok) {
          const json = await res.json();
          if (active && json.cash_balance !== undefined) {
            setOpeningBalance(Number(json.cash_balance));
            return;
          }
        }
      } catch { /* fallback */ }
      try {
        const planRes = await v2AuthFetch('/api/v2/r/cash-flow-plans', {
          headers: { 'Content-Type': 'application/json', 'x-company-id': company_code },
        });
        if (!active) return;
        if (planRes.ok) {
          const data = (await planRes.json().catch(() => null)) as { openingBalance?: number | null } | null;
          if (active && data && typeof data.openingBalance === 'number') setOpeningBalance(data.openingBalance);
          else if (active) setOpeningBalance(null);
        } else if (active) setOpeningBalance(null);
      } catch { if (active) setOpeningBalance(null); }
    })().finally(() => { if (active) setOpeningLoaded(true); });
    return () => { active = false; };
  }, [company_code]);

  const totalIn = flows.filter((f) => f.type === "IN").reduce((acc, curr) => acc + (curr.amount || 0), 0);
  const totalOut = flows.filter((f) => f.type === "OUT").reduce((acc, curr) => acc + (curr.amount || 0), 0);
  const { initialBalance, currentBalance, openingBalanceMissing } = calculateTreasuryBalance(openingBalance, totalIn, totalOut);

  const handleCreateCashFlow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company_code || !amount || Number(amount) <= 0) {
      toast.error(t('올바른 금액을 입력해 주세요.'));
      return;
    }
    setIsSubmitting(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const planId = activePlanId || '33333333-3333-4333-8333-333333333333';
      const itemPayload = {
        action: 'ADD_ITEMS',
        cash_flow_plan_id: planId,
        items: [{
          flow_date: today, direction: flowType, certainty: 'FORECAST',
          amount_krw: String(Math.round(Number(amount))),
          source_type: category.trim() || (flowType === "IN" ? "매출 수금" : "일반 지출"),
        }],
      };
      const res = await v2AuthFetch('/api/v2/finance/treasury', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-company-id': company_code,
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify(itemPayload),
      });

      if (!res.ok) {
        const fallbackRes = await v2AuthFetch('/api/v2/r/cash-flow-items', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-company-id': company_code,
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify({
            cash_flow_plan_id: planId,
            flow_date: today,
            direction: flowType,
            certainty: 'FORECAST',
            amount_krw: String(Math.round(Number(amount))),
            source_type: category.trim() || (flowType === "IN" ? "매출 수금" : "일반 지출"),
          }),
        });
        if (!fallbackRes.ok) {
          const errData = (await fallbackRes.json().catch(() => null)) as { error?: string | { message?: string } } | null;
          const msg = typeof errData?.error === 'string' ? errData.error : errData?.error?.message || 'Failed to save cash flow';
          throw new Error(msg);
        }
      }

      toast.success(t('자금 수지 내역이 저장되었습니다.'));
      setAmount("");
      setMemo("");
      setIsModalOpen(false);
      void loadV2Plan();
    } catch (err: unknown) {
      console.error("Failed to commit cash flow:", err);
      toast.error(t('자금 내역 저장 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    flows, loading: flowsLoading || !openingLoaded,
    totalIn, totalOut, initialBalance, currentBalance, openingBalanceMissing,
    isModalOpen, setIsModalOpen, flowType, setFlowType, amount, setAmount,
    category, setCategory, memo, setMemo, isSubmitting, handleCreateCashFlow,
  };
}
