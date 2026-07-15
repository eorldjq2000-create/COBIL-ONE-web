 "use client";

import { useState, useEffect } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export interface ReturnOrder {
  id: string;
  order_number: string;
  inspect_date: string;
  status: "PENDING" | "COMPLETED";
  items?: { item_id: string; item_name: string; qty: number }[];
}

export function useReturnProcessor() {
  const { appUser } = useAuth();
  const [returns, setReturns] = useState<ReturnOrder[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;

    // 반품 대장 실시간 로드
    const unsub = onSnapshot(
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
        const data = await res.json();
        toast.error(data.error || "반품 승인 처리에 실패했습니다.");
        return false;
      }
    } catch (err) {
      toast.error("서버 통신 중 오류가 발생했습니다.");
      return false;
    }
  };

  return {
    returns,
    loading,
    handleProcessReturn
  };
}
