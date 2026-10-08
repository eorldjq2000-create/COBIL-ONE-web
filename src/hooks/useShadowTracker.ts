"use client";

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy } from "firebase/firestore";
import { subscribeScoped } from "@/lib/branch/clientScope";
import { toast } from "sonner";
import { loadExcelJsEngine } from "@/lib/excel/excelEngine";
import {
  parseShadowTrackerWorksheet,
  reconcileShadowTracker,
  ShadowTrackerComparisonResult,
  ErpComparisonItem
} from "@/lib/excel/shadowTrackerParser";

export interface ErpProcessItem extends ErpComparisonItem {
  processId: string;
  order_number?: string;
  item_code?: string;
  item_name?: string;
  quantity: number;
  worker: string;
  status: string;
  date: string;
}

export function useShadowTracker() {
  const { appUser } = useAuth();
  const [erpDb, setErpDb] = useState<ErpProcessItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [matchResult, setMatchResult] = useState<ShadowTrackerComparisonResult | null>(null);
  const [skippedRowCount, setSkippedRowCount] = useState<number>(0);

  useEffect(() => {
    if (!appUser?.company_code) return;
    const q = query(
      collection(db, "Companies", appUser.company_code, "ProductionOrders"),
      orderBy("created_at", "desc")
    );

    const unsubscribe = subscribeScoped(q, (snapshot) => {
      const docs: ErpProcessItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        const orderNum = data.order_number || data.work_order || `PRC-${d.id.substring(0, 5)}`;
        const itemCode = data.product_code || data.item_code || data.canonical_code || data.mat_code || '';
        const itemName = data.product_name || data.item_name || data.bom_name || '';
        const qty = Number(data.quantity || data.target_qty || data.actual_qty || 0);

        return {
          processId: orderNum,
          order_number: orderNum,
          item_code: itemCode,
          item_name: itemName,
          quantity: qty,
          worker: data.worker || data.creator_name || data.created_by || "작업자",
          status: data.status || "IN_PROGRESS",
          date: data.due_date || data.planned_date || new Date().toISOString().split("T")[0]
        };
      });
      setErpDb(docs);
    }, (err) => {
      console.error("Shadow tracker ERP db sync error:", err);
    }, { orderBy: "created_at", direction: "desc" });

    return () => unsubscribe();
  }, [appUser?.company_code]);

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const ExcelJS = await loadExcelJsEngine("excel-load-shadow-tracker");
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(arrayBuffer);
      const worksheet = workbook.worksheets[0];

      if (!worksheet) {
        toast.error("엑셀 워크시트를 찾을 수 없습니다.");
        setIsUploading(false);
        return;
      }

      const { rows, skippedRowNumbers } = parseShadowTrackerWorksheet(worksheet);
      setSkippedRowCount(skippedRowNumbers.length);

      const comparison = reconcileShadowTracker(erpDb, rows);
      setMatchResult(comparison);
    } catch (err: any) {
      console.error("Shadow tracker excel parse error:", err);
      toast.error(err.message || "엑셀 파일 분석 중 오류가 발생했습니다.");
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  return {
    erpDb,
    isUploading,
    matchResult,
    skippedRowCount,
    handleExcelUpload,
  };
}
