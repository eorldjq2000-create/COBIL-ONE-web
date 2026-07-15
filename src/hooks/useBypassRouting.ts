 "use client";

import { useState } from "react";
import { toast } from "sonner";

export interface BypassRequest {
  work_order_id: string;
  reason_code: string; // 예: "MACHINE_ERROR", "URGENT_ORDER", "MATERIAL_DEFECT"
  worker_pin: string;
  comments: string;
}

export function useBypassRouting() {
  const [loading, setLoading] = useState(false);

  const handleBypassRequest = async (data: BypassRequest) => {
    if (!data.reason_code) {
      toast.error("예외 사유 코드를 필수로 선택해야 합니다.");
      return false;
    }
    if (data.worker_pin.length < 4) {
      toast.error("올바른 작업자 PIN 번호를 입력하십시오.");
      return false;
    }

    setLoading(true);
    const token = localStorage.getItem("cobil_auth_token") || "";

    try {
      const res = await fetch("/api/scm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          action: "BYPASS_ROUTE",
          payload: {
            bypassData: {
              ...data,
              requested_at: new Date().toISOString()
            }
          }
        })
      });

      if (res.ok) {
        toast.success("우회 공정 라우팅이 최종 승인 기입되었습니다.");
        return true;
      } else {
        const errData = await res.json();
        toast.error(errData.error || "우회 승인 처리 실패");
        return false;
      }
    } catch (err) {
      toast.error("서버 통신 오류가 발생했습니다.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  return {
    loading,
    handleBypassRequest
  };
}
