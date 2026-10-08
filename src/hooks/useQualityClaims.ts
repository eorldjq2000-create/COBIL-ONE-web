 "use client";

import { useState, useEffect } from "react";
import { collection } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { subscribeScoped } from "@/lib/branch/clientScope";

export interface QualityClaim {
  id: string;
  order_number: string;
  item_name: string;
  defect_qty: number;
  reason: string;
  status: "UNDER_REVIEW" | "RESOLVED";
  created_at: string;
}

export function useQualityClaims() {
  const { appUser } = useAuth();
  const [claims, setClaims] = useState<QualityClaim[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;

    const unsub = subscribeScoped(
      collection(db, "Companies", cc, "QualityClaims"),
      (snap) => {
        setClaims(snap.docs.map(doc => ({ id: doc.id, ...doc.data() as any })));
        setLoading(false);
      },
      (err) => {
        console.error("클레임 로드 실패:", err);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [appUser]);

  const handleSubmitClaim = async (claimData: Omit<QualityClaim, "id" | "status" | "created_at">) => {
    const token = localStorage.getItem("cobil_auth_token") || "";
    const cc = appUser?.company_code || "COBIL-DEMO";
    try {
      const res = await fetch("/api/scm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          action: "CLAIM_QUALITY",
          payload: {
            company_code: cc,
            claimData: {
              ...claimData,
              status: "UNDER_REVIEW",
              created_at: new Date().toISOString()
            }
          }
        })
      });

      if (res.ok) {
        toast.success("품질 결함 클레임이 상신 접수되었습니다.");
        return true;
      } else {
        // API 실패 시 실제 에러를 사용자에게 표시 — 거짓 성공 반환 금지
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "클레임 접수에 실패했습니다. 다시 시도해주세요.");
        return false;
      }
    } catch (err: any) {
      console.error("클레임 제출 오류:", err);
      toast.error(err.message || "서버 통신 중 오류가 발생했습니다.");
      return false;
    }
  };

  const handleResolveClaim = async (claimId: string) => {
    const token = localStorage.getItem("cobil_auth_token") || "";
    try {
      const res = await fetch("/api/scm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          action: "RESOLVE_CLAIM",
          payload: { claimId }
        })
      });

      if (res.ok) {
        toast.success("본 품질 클레임이 성공적으로 해결 종결되었습니다.");
        return true;
      } else {
        const data = await res.json();
        toast.error(data.error || "해결 처리에 실패했습니다.");
        return false;
      }
    } catch (err) {
      toast.error("서버 통신 중 오류가 발생했습니다.");
      return false;
    }
  };

  return {
    claims,
    loading,
    handleSubmitClaim,
    handleResolveClaim
  };
}
