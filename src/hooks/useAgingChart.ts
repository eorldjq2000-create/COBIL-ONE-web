"use client";

import { useState, useEffect } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy, doc, writeBatch, serverTimestamp } from "firebase/firestore";
import { toast } from "react-hot-toast";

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
      const batch = writeBatch(db);
      const journalRef = doc(collection(db, "Companies", appUser.company_code, "JournalEntries"));
      
      batch.set(journalRef, {
        date: new Date().toISOString().split("T")[0],
        title: "기말 대손충당금 결산 분개",
        debit: totalAllowance,
        credit: totalAllowance,
        debitAccount: "대손상각비",
        creditAccount: "대손충당금",
        status: "APPROVED",
        created_at: serverTimestamp(),
        created_by: appUser.user_name || "담당자"
      });

      await batch.commit();
      toast.success(t(`[결산 전표 발행 완료] 대손충당금 ${formatCurrency(totalAllowance)} 분개가 기안되었습니다.`));
    } catch (err: any) {
      console.error("Failed to commit journal entry batch:", err);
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
