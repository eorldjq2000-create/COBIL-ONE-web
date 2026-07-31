"use client";

import { useState, useEffect, useCallback } from "react";
import { collection, query, where, getDocs, doc, serverTimestamp, deleteDoc } from "firebase/firestore";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";

export interface ExpenseItem {
  id: string;
  title: string;
  category: "FIXED" | "VARIABLE";
  amount: number;
  date: string; // YYYY-MM-DD
  branch: string;
  memo?: string;
  created_at?: any;
}

export function useExpenseDashboard() {
  const { appUser } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  const currentMonthStr = new Date(new Date().getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7);
  const filterMonth = searchParams?.get("month") || currentMonthStr;

  const setFilterMonth = useCallback((month: string) => {
    router.push(`${pathname}?month=${month}`);
  }, [pathname, router]);

  const isHQAuth = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.branch === 'HQ' || appUser?.branch === '본사' || appUser?.custom_permissions?.canViewAllBranches;

  const [activeBranch, setActiveBranch] = useState(() => {
    if (appUser?.branch && appUser.branch !== 'HQ' && appUser.branch !== '본사' && !appUser.custom_permissions?.canViewAllBranches) {
      return appUser.branch;
    }
    return "전체";
  });

  useEffect(() => {
    if (appUser?.branch && appUser.branch !== 'HQ' && appUser.branch !== '본사' && !appUser.custom_permissions?.canViewAllBranches) {
      setActiveBranch(appUser.branch);
    }
  }, [appUser]);

  const DEFAULT_BRANCH = "본사";

  const { data: expenses = [], isLoading: loading, refetch: loadExpenses } = useQuery({
    queryKey: ["expenses", appUser?.company_code, filterMonth],
    queryFn: async () => {
      const cc = appUser?.company_code;
      if (!cc) return [];
      const startDay = `${filterMonth}-01`;
      const endDay = `${filterMonth}-31`;

      const q = query(
        collection(db, "Companies", cc, "Expenses"),
        where("date", ">=", startDay),
        where("date", "<=", endDay)
      );
      const snap = await getDocs(q);
      const items = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      })) as ExpenseItem[];

      items.sort((a, b) => a.date.localeCompare(b.date));
      return items;
    },
    enabled: !!appUser?.company_code && !isDemoMode,
    staleTime: 5 * 60 * 1000, // 5분
    placeholderData: keepPreviousData,
  });

  // 지출 등록 핸들러 (API-First Migration)
  const handleAddExpense = async (data: Omit<ExpenseItem, "id">) => {
    if (!appUser?.company_code) return;

    try {
      const { auth } = await import('@/lib/firebase');
      const token = await auth.currentUser?.getIdToken();
      
      // 멱등성 키 발급 (더블 클릭 방지)
      const idempotency_key = crypto.randomUUID();

      const response = await fetch('/api/finance/expenses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          ...data,
          idempotency_key
        })
      });

      if (!response.ok) {
        if (response.status === 409) {
           toast.error("이미 처리중인 요청입니다. (중복 방지)");
           return;
        }
        throw new Error('API Request Failed');
      }

      toast.success(`${data.category === "FIXED" ? "고정" : "변동"} 지출이 성공적으로 등록되었습니다.`);
      queryClient.invalidateQueries({ queryKey: ["expenses", appUser?.company_code] });
    } catch (err) {
      console.error(err);
      toast.error("지출 등록 실패");
    }
  };

  // 지출 내역 삭제 핸들러 (API-First Migration)
  const handleDeleteExpense = async (id: string) => {
    if (!confirm("해당 지출 내역을 삭제하시겠습니까?") || !appUser?.company_code) return;

    try {
      const { auth } = await import('@/lib/firebase');
      const token = await auth.currentUser?.getIdToken();

      const response = await fetch(`/api/finance/expenses?id=${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (!response.ok) {
        if (response.status === 403) {
           toast.error("삭제 권한이 없습니다.");
           return;
        }
        throw new Error('API Request Failed');
      }

      toast.success("지출 내역 삭제 완료");
      queryClient.invalidateQueries({ queryKey: ["expenses", appUser?.company_code] });
    } catch (err) {
      console.error(err);
      toast.error("지출 내역 삭제 실패");
    }
  };

  // --- 지점 및 지출 카테고리별 요약 집계 연산 ---
  const getFilteredExpenses = () => {
    if (activeBranch === "전체") return expenses;
    return expenses.filter(e => e.branch === activeBranch);
  };

  const filtered = getFilteredExpenses();

  // 고정 지출 집계
  const fixedItems = filtered.filter(e => e.category === "FIXED");
  const fixedTotal = fixedItems.reduce((acc, curr) => acc + curr.amount, 0);

  // 변동 지출 집계
  const variableItems = filtered.filter(e => e.category === "VARIABLE");
  const variableTotal = variableItems.reduce((acc, curr) => acc + curr.amount, 0);

  // 총 지출
  const grandTotal = fixedTotal + variableTotal;

  const mockExpenses: ExpenseItem[] = [
    { id: "e1", title: "사무실 임대료", category: "FIXED", amount: 2500000, date: new Date().toISOString().slice(0, 7) + "-01", branch: "본사" },
    { id: "e2", title: "인터넷 및 통신비", category: "FIXED", amount: 150000, date: new Date().toISOString().slice(0, 7) + "-05", branch: "본사" },
    { id: "e3", title: "영업용 차량 주유비", category: "VARIABLE", amount: 450000, date: new Date().toISOString().slice(0, 7) + "-12", branch: "본사" },
    { id: "e4", title: "직원 회식비", category: "VARIABLE", amount: 800000, date: new Date().toISOString().slice(0, 7) + "-15", branch: "본사" },
    { id: "e5", title: "소프트웨어 구독료", category: "FIXED", amount: 350000, date: new Date().toISOString().slice(0, 7) + "-20", branch: "본사" }
  ];

  const effectiveExpenses = isDemoMode ? [...mockExpenses, ...filtered] : filtered;
  
  const effectiveFixed = effectiveExpenses.filter(e => e.category === "FIXED");
  const effectiveVariable = effectiveExpenses.filter(e => e.category === "VARIABLE");

  return {
    loading: isDemoMode ? false : loading,
    filterMonth,
    setFilterMonth,
    activeBranch,
    setActiveBranch,
    expenses: effectiveExpenses,
    summary: {
      grandTotal: effectiveExpenses.reduce((acc, curr) => acc + curr.amount, 0),
      fixedTotal: effectiveFixed.reduce((acc, curr) => acc + curr.amount, 0),
      fixedCount: effectiveFixed.length,
      variableTotal: effectiveVariable.reduce((acc, curr) => acc + curr.amount, 0),
      variableCount: effectiveVariable.length
    },
    handleAddExpense,
    handleDeleteExpense,
    loadExpenses
  };
}
