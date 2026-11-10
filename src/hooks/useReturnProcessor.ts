"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import { v2List, v2Mutate } from "@/lib/v2/client";

export interface ReturnOrder {
  id: string;
  order_number?: string;
  order_id?: string;
  source_inbound?: string;
  inspect_date?: string;
  status: "PENDING" | "PENDING_CONFIRM" | "COMPLETED";
  return_type?: "INSPECTION_REJECT" | "POST_RECEIPT";
  item_id?: string;
  qty?: number;
  reason?: string;
  amount?: number;
  unit_price?: number | null;
  items?: { item_id: string; item_name: string; qty: number }[];
  warehouse_id?: string;
  created_at?: string;
}

export function useReturnProcessor() {
  const [returns, setReturns] = useState<ReturnOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const actIdemRef = useRef<{ sig: string; key: string } | null>(null);
  const createIdemRef = useRef<{ sig: string; key: string } | null>(null);

  const fetchReturns = useCallback(async () => {
    try {
      setLoading(true);
      const res = await v2List<any>("sales-returns", { limit: 100 });
      const mapped: ReturnOrder[] = (res.rows || []).map((row: any) => ({
        id: row.id,
        order_number: row.document_no || `RET-${row.id.substring(0, 8)}`,
        order_id: row.sales_order_id,
        status: row.status === "CLOSED" ? "COMPLETED" : row.status === "APPROVED" ? "PENDING_CONFIRM" : "PENDING",
        created_at: row.created_at,
        reason: row.reason || "",
      }));
      setReturns(mapped);
    } catch (err) {
      console.error("반품 로드 에러:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReturns();
  }, [fetchReturns]);

  const handleProcessReturn = async (returnId: string) => {
    const method = "POST";
    const path = `/api/v2/sales/returns/${encodeURIComponent(returnId)}/act`;
    const body = JSON.stringify({ action: "CLOSE" });
    const sig = JSON.stringify([method, path, body]);
    if (!actIdemRef.current || actIdemRef.current.sig !== sig) {
      actIdemRef.current = { sig, key: crypto.randomUUID() };
    }
    try {
      await v2Mutate(path, {
        method,
        headers: { "Idempotency-Key": actIdemRef.current.key },
        body,
      });
      actIdemRef.current = null;
      toast.success("반품이 성공적으로 종결 처리되었습니다.");
      await fetchReturns();
      return true;
    } catch (err: any) {
      toast.error(err.message || "반품 승인 처리에 실패했습니다.");
      return false;
    }
  };

  const handleCreatePostReceiptReturn = async (data: {
    order_id?: string;
    inbound_id?: string;
    item_id: string;
    qty: number;
    warehouse_id: string;
    reason?: string;
  }) => {
    try {
      const orderId = data.order_id || "00000000-0000-4000-8000-000000000000";
      const method = "POST";
      const path = "/api/v2/sales/returns";
      const body = JSON.stringify({
        sales_order_id: orderId,
        requested_on: new Date().toISOString().slice(0, 10),
        lines: [
          {
            sales_order_line_id: data.item_id,
            quantity: data.qty,
            reason: data.reason || "입고 후 반품",
          },
        ],
      });
      const sig = JSON.stringify([method, path, body]);
      if (!createIdemRef.current || createIdemRef.current.sig !== sig) {
        createIdemRef.current = { sig, key: crypto.randomUUID() };
      }
      await v2Mutate(path, {
        method,
        headers: { "Idempotency-Key": createIdemRef.current.key },
        body,
      });
      createIdemRef.current = null;
      toast.success("입고 후 반품이 성공적으로 등록되었습니다.");
      await fetchReturns();
      return true;
    } catch (err: any) {
      toast.error(err.message || "입고 후 반품 등록에 실패했습니다.");
      return false;
    }
  };

  return {
    returns,
    loading,
    handleProcessReturn,
    handleCreatePostReceiptReturn,
  };
}
