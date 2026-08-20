"use client";

import { useState, useEffect } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy, doc, writeBatch, serverTimestamp, limit } from "firebase/firestore";
import { toast } from "react-hot-toast";

export interface CashFlow {
  id: string;
  date: string;
  type: "IN" | "OUT";
  amount: number;
  category: string;
  memo: string;
  created_at?: any;
}

export function useTreasuryFlows() {
  const { t } = useLanguage();
  const { appUser } = useAuth();

  const [flows, setFlows] = useState<CashFlow[]>([]);
  const [loading, setLoading] = useState(true);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [flowType, setFlowType] = useState<"IN" | "OUT">("IN");
  const [amount, setAmount] = useState<number | "">("");
  const [category, setCategory] = useState("매출 수금");
  const [memo, setMemo] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }
    const q = query(
      collection(db, "Companies", appUser.company_code, "CashFlows"),
      orderBy("created_at", "desc"),
      limit(200)
    );
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(d => ({ ...(d.data() as CashFlow), id: d.id }));
      setFlows(docs);
      setLoading(false);
    }, (err) => {
      console.error("CashFlows sync error:", err);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [appUser?.company_code]);

  const totalIn = flows.filter(f => f.type === "IN").reduce((acc, curr) => acc + (curr.amount || 0), 0);
  const totalOut = flows.filter(f => f.type === "OUT").reduce((acc, curr) => acc + (curr.amount || 0), 0);
  const initialBalance = 5000000;
  const currentBalance = initialBalance + totalIn - totalOut;

  const handleCreateCashFlow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser?.company_code || !amount || Number(amount) <= 0) {
      toast.error(t('올바른 금액을 입력해 주세요.'));
      return;
    }
    setIsSubmitting(true);
    try {
      const batch = writeBatch(db);
      const newRef = doc(collection(db, "Companies", appUser.company_code, "CashFlows"));

      batch.set(newRef, {
        type: flowType,
        amount: Number(amount),
        category: category.trim() || (flowType === "IN" ? "매출 수금" : "일반 지출"),
        memo: memo.trim(),
        date: new Date().toISOString().split("T")[0],
        created_at: serverTimestamp(),
        created_by: appUser.user_name || "담당자"
      });

      await batch.commit();
      toast.success(t('자금 수지 내역이 저장되었습니다.'));
      setAmount("");
      setMemo("");
      setIsModalOpen(false);
    } catch (err: any) {
      console.error("Failed to commit writeBatch:", err);
      toast.error(t('자금 내역 저장 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    flows,
    loading,
    totalIn,
    totalOut,
    currentBalance,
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
    handleCreateCashFlow
  };
}
