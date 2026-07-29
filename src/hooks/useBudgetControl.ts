"use client";

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy, doc, writeBatch, serverTimestamp } from "firebase/firestore";
import toast from 'react-hot-toast';
import { hasPermission } from '@/utils/permissions';

export interface Budget {
  id: string;
  department: string;
  total_allocated: number;
  spent: number;
  remaining: number;
}

export interface BudgetLog {
  id: string;
  department: string;
  amount: number;
  desc: string;
  date: string;
  status: string;
}

export function useBudgetControl() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [logs, setLogs] = useState<BudgetLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [year, setYear] = useState(new Date().getFullYear().toString());

  const [showAllocateModal, setShowAllocateModal] = useState(false);
  const [newAlloc, setNewAlloc] = useState({ department: '', amount: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 1. Budgets 실시간 구독
  useEffect(() => {
    if (!appUser?.company_code) {
      setIsLoading(false);
      return;
    }
    const q = query(
      collection(db, "Companies", appUser.company_code, "Budgets"),
      orderBy("created_at", "desc")
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map((d) => {
        const data = d.data();
        const total = Number(data.total_allocated || 0);
        const spent = Number(data.spent || 0);
        return {
          id: d.id,
          department: data.department || "기본 부서",
          total_allocated: total,
          spent: spent,
          remaining: total - spent,
        };
      });
      setBudgets(docs);
      setIsLoading(false);
    }, (err) => {
      console.error("Budgets sync error:", err);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [appUser?.company_code]);

  // 2. Expenses 지출 로그 구독
  useEffect(() => {
    if (!appUser?.company_code) return;
    const q = query(
      collection(db, "Companies", appUser.company_code, "Expenses"),
      orderBy("created_at", "desc")
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const logDocs = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          department: data.department || data.category || "일반 지출",
          amount: Number(data.amount || 0),
          desc: data.description || data.memo || "지출 증빙",
          date: data.date || new Date().toISOString().split("T")[0],
          status: "COMPLETED",
        };
      });
      setLogs(logDocs);
    }, (err) => {
      console.error("Expenses log sync error:", err);
    });

    return () => unsubscribe();
  }, [appUser?.company_code]);

  const handleAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser?.company_code || !newAlloc.department.trim() || !newAlloc.amount || Number(newAlloc.amount) <= 0) {
      toast.error(t('부서명과 올바른 예산 금액을 입력해 주세요.'));
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/finance/budget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'ALLOCATION',
          department: newAlloc.department.trim(),
          amount: Number(newAlloc.amount),
          year: year
        })
      });
      const result = await response.json();
      if (!response.ok || result.error) {
        throw new Error(result.error || 'Failed to allocate budget');
      }

      toast.success(t('신규 예산이 정상 할당되었습니다.'));
      setNewAlloc({ department: '', amount: '' });
      setShowAllocateModal(false);
    } catch (err: any) {
      console.error("Failed to commit budget allocation:", err);
      toast.error(t('예산 할당 중 오류가 발생했습니다.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasCustomPermission = hasPermission(appUser, 'canViewFinance', appUser?.companyDefaultWriteRank);
  const canAllocate = hasPermission(appUser, 'canWriteFinance', appUser?.companyDefaultWriteRank);

  return {
    budgets,
    logs,
    isLoading,
    year,
    setYear,
    showAllocateModal,
    setShowAllocateModal,
    newAlloc,
    setNewAlloc,
    isSubmitting,
    handleAllocate,
    hasCustomPermission,
    canAllocate,
  };
}
