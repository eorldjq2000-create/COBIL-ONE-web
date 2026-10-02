import { useState, useEffect, useDeferredValue, useMemo, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { collection, query, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { Item } from "./types";

interface UseItemTableSubmitActionsParams { [key: string]: any; }

export function useItemTableSubmitActions(params: UseItemTableSubmitActionsParams) {
  const { company_code, dispatchApi, listId, setIsSubmittingOrder, setIsSubmittingTx, setItems } = params;

  const handleTransactionSubmit = async (
    item: Item,
    type: "IN" | "OUT",
    qtyStr: string,
    memo: string,
    reasonCode?: string
  ) => {
    if (!company_code || !listId) return;
    const qty = Number(qtyStr);
    if (!qty || qty <= 0) {
      toast.error("올바른 수량을 입력해주세요.");
      return;
    }
    setIsSubmittingTx(true);
    try {
      const idempotencyKey = crypto.randomUUID
        ? crypto.randomUUID()
        : Math.random().toString(36).substring(2);
      const payload: Record<string, unknown> = {
        company_code,
        listId,
        item,
        type,
        qty,
        memo: memo.trim() || null,
        idempotencyKey,
      };
      if (reasonCode && reasonCode.trim() !== "") {
        payload.reason_code = reasonCode.trim();
      }
      await dispatchApi("/api/inventory/transactions", "POST", payload);
          setItems((prev: Item[]) => prev.map((p: Item) => {
            if (p.item_id === item.item_id) {
              let newQty = p.quantity;
              if (type === "IN") newQty += qty;
              else newQty -= qty;
              return { ...p, quantity: newQty };
            }
            return p;
          }));
          toast.success(`${type === "IN" ? "입고" : "출고"} 처리가 완료되었습니다.`);
        } catch (error: any) {
          console.error(error);
          toast.error(error.message || "트랜잭션 처리 실패");
        } finally {
          setIsSubmittingTx(false);
        }
      };
  const handleOrderSubmit = async (item: Item, orderQtyStr: string, orderClient: string, managerName: string) => {
        if (!company_code) return;
        const qty = Number(orderQtyStr);
        if (!qty || qty <= 0) {
          toast.error("올바른 수량을 입력해주세요.");
          return;
        }
        setIsSubmittingOrder(true);
        try {
          await dispatchApi("/api/inventory/orders", "POST", {
            company_code,
            item,
            qty,
            orderClient: orderClient || null,
            managerName: managerName || null
          });
          toast.success("발주 요청 상신이 완료되었습니다.");
        } catch (e: any) {
          console.error(e);
          toast.error(e.message || "발주 요청 실패");
        } finally {
          setIsSubmittingOrder(false);
        }
      };

  return { handleTransactionSubmit, handleOrderSubmit };
}
