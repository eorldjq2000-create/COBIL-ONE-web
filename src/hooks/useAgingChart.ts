"use client";

import { useState, useEffect } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy } from "firebase/firestore";
import { toast } from "react-hot-toast";
import { useApiClient } from "@/lib/apiClient";

export interface AgingBucket {
  period: string;
  amount: number;
  allowanceRate: number;
}

export interface Receivable {
  id: string;
  client: string;
  amount: number;
  dueDate: string;
}

export function useAgingChart() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();

  const [receivables, setReceivables] = useState<Receivable[]>([]);
  const [loading, setLoading] = useState(true);
  const [buckets, setBuckets] = useState<AgingBucket[]>([
    { period: '정상 (기한 내)', amount: 0, allowanceRate: 0.01 },
    { period: '1~30일 연체', amount: 0, allowanceRate: 0.05 },
    { period: '31~60일 연체', amount: 0, allowanceRate: 0.20 },
    { period: '61~90일 연체', amount: 0, allowanceRate: 0.50 },
    { period: '90일 초과 (악성)', amount: 0, allowanceRate: 1.00 },
  ]);

  useEffect(() => {
    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }
    const q = query(
      collection(db, "Companies", appUser.company_code, "SalesOrders"),
      orderBy("created_at", "desc")
    );
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const arList: Receivable[] = [];
      snapshot.docs.forEach((d) => {
        const data = d.data();
        const unpaid = Number(data.unpaid_amount || data.total_amount || 0);
        if (unpaid > 0) {
          arList.push({
            id: d.id,
            client: data.client_name || data.client || "기본 거래처",
            amount: unpaid,
            dueDate: data.due_date || data.delivery_date || new Date().toISOString().split("T")[0]
          });
        }
      });

      setReceivables(arList);

      const newBuckets: AgingBucket[] = [
        { period: '정상 (기한 내)', amount: 0, allowanceRate: 0.01 },
        { period: '1~30일 연체', amount: 0, allowanceRate: 0.05 },
        { period: '31~60일 연체', amount: 0, allowanceRate: 0.20 },
        { period: '61~90일 연체', amount: 0, allowanceRate: 0.50 },
        { period: '90일 초과 (악성)', amount: 0, allowanceRate: 1.00 },
      ];

      const today = new Date();

      arList.forEach(r => {
        const due = new Date(r.dueDate);
        const diffTime = today.getTime() - due.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        if (diffDays <= 0) newBuckets[0].amount += r.amount;
        else if (diffDays <= 30) newBuckets[1].amount += r.amount;
        else if (diffDays <= 60) newBuckets[2].amount += r.amount;
        else if (diffDays <= 90) newBuckets[3].amount += r.amount;
        else newBuckets[4].amount += r.amount;
      });

      setBuckets(newBuckets);
      setLoading(false);
    }, (err) => {
      console.error("SalesOrders AR sync error:", err);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [appUser?.company_code]);

  const totalAR = buckets.reduce((acc, b) => acc + b.amount, 0);
  const totalAllowance = buckets.reduce((acc, b) => acc + (b.amount * b.allowanceRate), 0);

  const handleCreateJournal = async () => {
    if (!appUser?.company_code) return;
    if (totalAllowance <= 0) {
      toast.error(t('발행할 대손충당금 대상 미수금이 없습니다.'));
      return;
    }
    try {
      const response = await apiFetch('/api/finance/aging/journal', {
        method: 'POST',
        body: JSON.stringify({ totalAllowance })
      });

      if (!response.ok) {
        const resData = await response.json().catch(() => ({}));
        throw new Error(resData.error || 'API call failed');
      }

      toast.success(t(`[결산 전표 발행 완료] 대손충당금 ${formatCurrency(totalAllowance)} 분개가 기안되었습니다.`));
    } catch (err: any) {
      console.error("Failed to commit journal entry:", err);
      toast.error(t('전표 발행 중 오류가 발생했습니다.'));
    }
  };

  return {
    receivables,
    loading,
    buckets,
    totalAR,
    totalAllowance,
    handleCreateJournal,
  };
}
