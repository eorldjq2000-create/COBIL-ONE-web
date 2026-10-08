"use client";

import { useState, useEffect } from "react";
import { collection } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { subscribeScoped } from "@/lib/branch/clientScope";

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
  const { appUser } = useAuth();
  const [returns, setReturns] = useState<ReturnOrder[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;

    const unsub = subscribeScoped(
      collection(db, "Companies", cc, "Returns"),
      (snap) => {
        setReturns(snap.docs.map(doc => ({ id: doc.id, ...doc.data() as any })));
        setLoading(false);
      },
      (err) => {
        console.error("반품 로드 에러:", err);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [appUser]);

  const handleProcessReturn = async (returnId: string) => {
    const token = localStorage.getItem("cobil_auth_token") || "";
    try {
      const res = await fetch("/api/scm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          action: "PROCESS_RETURN",
          payload: { returnId }
        })
      });

      if (res.ok) {
        toast.success("반품이 성공적으로 종결 처리되었습니다.");
        return true;
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "반품 승인 처리에 실패했습니다.");
        return false;
      }
    } catch {
      toast.error("서버 통신 중 오류가 발생했습니다.");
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
    const token = localStorage.getItem("cobil_auth_token") || "";
    try {
      const res = await fetch("/api/scm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          action: "PROCESS_RETURN",
          payload: {
            action: "CREATE_POST_RECEIPT_RETURN",
            return_type: "POST_RECEIPT",
            ...data
          }
        })
      });

      if (res.ok) {
        toast.success("입고 후 반품이 성공적으로 등록되었습니다.");
        return true;
      } else {
        const json = await res.json().catch(() => ({}));
        toast.error(json.error || "입고 후 반품 등록에 실패했습니다.");
        return false;
      }
    } catch {
      toast.error("서버 통신 중 오류가 발생했습니다.");
      return false;
    }
  };

  return {
    returns,
    loading,
    handleProcessReturn,
    handleCreatePostReceiptReturn
  };
}
