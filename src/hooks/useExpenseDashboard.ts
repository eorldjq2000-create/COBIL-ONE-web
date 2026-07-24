"use client";

import { useState, useEffect, useCallback } from "react";
import { collection, query, where, getDocs, addDoc, doc, serverTimestamp, deleteDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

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
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterMonth, setFilterMonth] = useState(new Date().toISOString().slice(0, 7)); // YYYY-MM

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

  const loadExpenses = useCallback(async () => {
    if (!appUser?.company_code) return;
    setLoading(true);
    const cc = appUser.company_code;

    try {
      const startDay = `${filterMonth}-01`;
      const endDay = `${filterMonth}-31`;

      const q = query(
        collection(db, "Companies", cc, "Expenses"),
        where("date", ">=", startDay),
        where("date", "<=", endDay)
      );
      const snap = await getDocs(q);

      let items = snap.docs.map(d => ({
        id: d.id,
        ...d.data()
      })) as ExpenseItem[];

      if (items.length === 0) {
        // 난수 내부 설정 (Mock Data Fallback)
        const categories: ("FIXED"|"VARIABLE")[] = ["FIXED", "VARIABLE"];
        for(let i=0; i<6; i++) {
          items.push({
            id: `mock-${i}`,
            title: `(샘플) 자동 발생 지출 내역 ${i+1}`,
            category: categories[Math.floor(Math.random() * 2)],
            amount: Math.floor(Math.random() * 3000000) + 100000,
            date: `${filterMonth}-${String(Math.floor(Math.random() * 28) + 1).padStart(2, '0')}`,
            branch: "본사"
          });
        }
      }

      items.sort((a, b) => a.date.localeCompare(b.date));
      setExpenses(items);
    } catch (e) {
      console.error(e);
      toast.error("지출 내역 로드 실패");
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code, filterMonth]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  // 지출 등록 핸들러
  const handleAddExpense = async (data: Omit<ExpenseItem, "id">) => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;

    try {
      await addDoc(collection(db, "Companies", cc, "Expenses"), {
        ...data,
        amount: Number(data.amount),
        created_at: serverTimestamp()
      });
      toast.success(`${data.category === "FIXED" ? "고정" : "변동"} 지출이 성공적으로 등록되었습니다.`);
      loadExpenses();
    } catch (err) {
      console.error(err);
      toast.error("지출 등록 실패");
    }
  };

  // 지출 삭제 핸들러
  const handleDeleteExpense = async (id: string) => {
    if (!confirm("해당 지출 내역을 삭제하시겠습니까?") || !appUser?.company_code) return;
    const cc = appUser.company_code;

    try {
      await deleteDoc(doc(db, "Companies", cc, "Expenses", id));
      toast.success("지출 내역 삭제 완료");
      loadExpenses();
    } catch (err) {
      console.error(err);
      toast.error("지출 삭제 실패");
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

  return {
    loading,
    filterMonth,
    setFilterMonth,
    activeBranch,
    setActiveBranch,
    expenses: filtered,
    summary: {
      grandTotal,
      fixedTotal,
      fixedCount: fixedItems.length,
      variableTotal,
      variableCount: variableItems.length
    },
    handleAddExpense,
    handleDeleteExpense,
    loadExpenses
  };
}
