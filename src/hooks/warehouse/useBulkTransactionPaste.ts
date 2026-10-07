"use client";

import { useState, useCallback, useRef } from "react";
import { collection, getDocs } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";

export interface BulkPasteRow {
  item_name?: string;
  quantity?: number | string;
  type?: string;
  target?: string;
  memo?: string;
  [key: string]: unknown;
}

export interface UseBulkTransactionPasteParams {
  company_code?: string | null;
  selectedListId?: string | null;
  onSuccess?: () => void;
}

interface ValidPlan {
  rowNum: number;
  type: "IN" | "OUT";
  qty: number;
  item: { item_id: string; item_name: string; sku_code?: string };
  memo: string;
}

export function useBulkTransactionPaste({ company_code, selectedListId, onSuccess }: UseBulkTransactionPasteParams) {
  const { t } = useLanguage();
  const [isProcessing, setIsProcessing] = useState(false);
  const isProcessingRef = useRef(false);

  const handleBulkPaste = useCallback(async (parsedRows: Partial<BulkPasteRow>[]) => {
    if (isProcessingRef.current) return;
    if (!selectedListId || selectedListId === "all") {
      toast.error(t("붙여넣기 전에 창고를 선택하세요"));
      return;
    }
    if (!parsedRows || parsedRows.length === 0) return;
    if (parsedRows.length > 200) {
      toast.error(t("한 번에 200행까지 붙여넣을 수 있습니다"));
      return;
    }
    if (!company_code) {
      toast.error(t("권한 없음"));
      return;
    }

    isProcessingRef.current = true;
    setIsProcessing(true);

    try {
      const snap = await getDocs(collection(db, "Companies", company_code, "Lists", selectedListId, "Items"));
      const items = snap.docs
        .map((d) => ({ item_id: d.id, ...(d.data() as { item_name?: string; sku_code?: string; is_deleted?: boolean }) }))
        .filter((it) => !it.is_deleted);

      const validPlans: ValidPlan[] = [];
      const issues: { row: number; reason: string }[] = [];
      let skippedCount = 0;

      parsedRows.forEach((row, idx) => {
        const rowNum = idx + 1;
        const rawType = String(row.type ?? "").trim();
        const txType = (rawType === "입고" || rawType === "IN" || rawType === "in") ? "IN" : (rawType === "출고" || rawType === "OUT" || rawType === "out") ? "OUT" : null;
        if (!txType) {
          skippedCount++;
          issues.push({ row: rowNum, reason: t("구분 없음") });
          return;
        }

        const rawQty = row.quantity;
        const parsedQty = typeof rawQty === "number" ? rawQty : Number(String(rawQty ?? "").replace(/,/g, "").trim());
        if (!Number.isInteger(parsedQty) || parsedQty < 1) {
          skippedCount++;
          issues.push({ row: rowNum, reason: t("수량 오류") });
          return;
        }

        const targetName = String(row.item_name ?? "").trim();
        const matches = targetName ? items.filter((it) => (it.item_name || "").trim() === targetName) : [];
        if (matches.length === 0) {
          skippedCount++;
          issues.push({ row: rowNum, reason: t("품목 없음") });
          return;
        }
        if (matches.length > 1) {
          skippedCount++;
          issues.push({ row: rowNum, reason: t("품목명 중복") });
          return;
        }

        const matched = matches[0];
        const target = String(row.target ?? "").trim();
        const rawMemo = String(row.memo ?? "").trim();
        const memo = target && rawMemo ? `${target} / ${rawMemo}` : target || rawMemo || t("엑셀 붙여넣기");

        validPlans.push({
          rowNum,
          type: txType,
          qty: parsedQty,
          item: { item_id: matched.item_id, item_name: matched.item_name || targetName, ...(matched.sku_code ? { sku_code: matched.sku_code } : {}) },
          memo,
        });
      });

      let savedCount = 0;
      let failedCount = 0;

      for (const plan of validPlans) {
        const idempotencyKey = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2);
        const payload = { company_code, listId: selectedListId, item: plan.item, type: plan.type, qty: plan.qty, memo: plan.memo, idempotencyKey };

        try {
          const token = await auth.currentUser?.getIdToken().catch(() => null);
          const headers: Record<string, string> = { "Content-Type": "application/json" };
          if (token) headers["Authorization"] = `Bearer ${token}`;

          const res = await fetch("/api/inventory/transactions", { method: "POST", headers, body: JSON.stringify(payload) });
          const data = await res.json().catch(() => ({}));

          if (!res.ok || data.success === false) {
            failedCount++;
            const failReason = data.code === "INSUFFICIENT_STOCK" ? t("재고 부족") : data.error || (res.status === 403 ? t("권한 없음") : `HTTP ${res.status}`);
            issues.push({ row: plan.rowNum, reason: failReason });
          } else {
            savedCount++;
          }
        } catch (err: unknown) {
          failedCount++;
          issues.push({ row: plan.rowNum, reason: err instanceof Error ? err.message : t("요청 실패") });
        }
      }

      issues.sort((a, b) => a.row - b.row);
      let summary = `${t("저장")} ${savedCount}${t("건")} · ${t("건너뜀")} ${skippedCount}${t("건")} · ${t("실패")} ${failedCount}${t("건")}`;
      if (issues.length > 0) {
        summary += ` (${issues.slice(0, 5).map((i) => `${i.row}${t("행")}: ${i.reason}`).join(", ")})`;
      }

      if (failedCount === 0 && skippedCount === 0) {
        toast.success(summary);
      } else {
        toast.info(summary);
      }

      if (savedCount > 0 && onSuccess) onSuccess();
    } finally {
      isProcessingRef.current = false;
      setIsProcessing(false);
    }
  }, [company_code, selectedListId, onSuccess, t]);

  return { handleBulkPaste, isProcessing };
}
