"use client";

import { useState, useEffect } from "react";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { collection, query, onSnapshot, orderBy } from "firebase/firestore";
import { subscribeScoped } from "@/lib/branch/clientScope";
import { TaxInvoice, CardTransaction } from "./types";

export function useTaxSubscriptions(company_code?: string) {
  const [taxInvoices, setTaxInvoices] = useState<TaxInvoice[]>([]);
  const [cardLogs, setCardLogs] = useState<CardTransaction[]>([]);
  const [loading, setLoading] = useState(true);

  // 1. TaxInvoices 실시간 구독
  useEffect(() => {
    if (isLocalInstallMode() || !db || !company_code) {
      setLoading(false);
      return;
    }
    const q = query(
      collection(db, "Companies", company_code, "TaxInvoices"),
      orderBy("created_at", "desc")
    );

    const unsubscribe = subscribeScoped(q, (snapshot) => {
      const docs = snapshot.docs.map(d => ({ ...(d.data() as TaxInvoice), id: d.id }));
      setTaxInvoices(docs);
      setLoading(false);
    }, (err) => {
      console.error("TaxInvoices sync error:", err);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [company_code]);

  // 2. CardTransactions 실시간 구독
  useEffect(() => {
    if (isLocalInstallMode() || !db || !company_code) return;
    const q = query(
      collection(db, "Companies", company_code, "CardTransactions"),
      orderBy("created_at", "desc")
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(d => {
        const data = d.data();
        const merchant = data.merchant_name || "";
        const isDeductible = !merchant.includes("스타벅스") && !merchant.includes("김밥천국");
        return {
          id: d.id,
          card_no: data.card_no || "9401-****-****-0000",
          approved_at: data.approved_at || new Date().toISOString().replace("T", " ").substring(0, 19),
          merchant_name: merchant || "일반 가맹점",
          amount: Number(data.amount || 0),
          deductibleStatus: isDeductible ? 'DEDUCTIBLE' : 'NON_DEDUCTIBLE',
          categoryRecommendation: isDeductible ? '복리후생비(손금인정)' : '사적경비(불공제 대상)'
        } as CardTransaction;
      });
      setCardLogs(docs);
    }, (err) => console.error("CardTransactions sync error:", err));

    return () => unsubscribe();
  }, [company_code]);

  return { taxInvoices, cardLogs, loading };
}
