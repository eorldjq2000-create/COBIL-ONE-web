"use client";

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy } from "firebase/firestore";

export interface ErpProcessItem {
  processId: string;
  worker: string;
  status: string;
  date: string;
}

export function useShadowTracker() {
  const { appUser } = useAuth();
  const [erpDb, setErpDb] = useState<ErpProcessItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [matchResult, setMatchResult] = useState<any[] | null>(null);

  useEffect(() => {
    if (!appUser?.company_code) return;
    const q = query(
      collection(db, "Companies", appUser.company_code, "ProductionOrders"),
      orderBy("created_at", "desc")
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs: ErpProcessItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          processId: data.order_number || `PRC-${d.id.substring(0, 5)}`,
          worker: data.worker || data.created_by || "작업자",
          status: data.status || "IN_PROGRESS",
          date: data.due_date || new Date().toISOString().split("T")[0]
        };
      });
      setErpDb(docs);
    }, (err) => {
      console.error("Shadow tracker ERP db sync error:", err);
    });

    return () => unsubscribe();
  }, [appUser?.company_code]);

  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    setIsUploading(true);
    
    setTimeout(() => {
      const sampleShadow = [
        { processId: erpDb[0]?.processId || 'PRC-001', worker: erpDb[0]?.worker || '홍길동', status: erpDb[0]?.status || 'COMPLETED' },
        { processId: erpDb[1]?.processId || 'PRC-002', worker: '김철수', status: 'COMPLETED' },
        { processId: 'PRC-999', worker: '박지성', status: 'COMPLETED' },
      ];

      const results = sampleShadow.map(shadowItem => {
        const erpItem = erpDb.find(dbItem => dbItem.processId === shadowItem.processId);
        if (!erpItem) {
          return { ...shadowItem, matchStatus: 'MISSING_IN_ERP', erpStatus: '없음' };
        }
        if (erpItem.status !== shadowItem.status) {
          return { ...shadowItem, matchStatus: 'MISMATCH', erpStatus: erpItem.status };
        }
        return { ...shadowItem, matchStatus: 'MATCH', erpStatus: erpItem.status };
      });
      
      erpDb.forEach(erpItem => {
        const shadowItem = sampleShadow.find(s => s.processId === erpItem.processId);
        if (!shadowItem) {
          results.push({
            processId: erpItem.processId,
            worker: erpItem.worker,
            status: '없음',
            matchStatus: 'MISSING_IN_SHADOW',
            erpStatus: erpItem.status
          });
        }
      });

      setMatchResult(results);
      setIsUploading(false);
    }, 1200);
  };

  return {
    erpDb,
    isUploading,
    matchResult,
    handleExcelUpload,
  };
}
