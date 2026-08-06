 "use client";

import { useState } from "react";
import { toast } from "sonner";

export interface BypassRequest {
  work_order_id: string;
  reason_code: string; // 예: "MACHINE_ERROR", "URGENT_ORDER", "MATERIAL_DEFECT"
  worker_id: string; // 1차 실무 담당 사원 ID
  worker_pin: string; // 1차 실무 PIN
  manager_id: string; // 2차 승인 공장장/QA ID
  manager_pin: string; // 2차 승인 공장장 PIN
  comments: string;
}

export function useBypassRouting() {
  const [loading, setLoading] = useState(false);

  const handleBypassRequest = async (data: BypassRequest) => {
    if (!data.reason_code) {
      toast.error("예외 사유 코드를 필수로 선택해야 합니다.");
      return false;
    }
    if (!data.worker_id || data.worker_pin.length < 4) {
      toast.error("1차 담당 작업자의 ID 및 PIN(4자리 이상)을 입력하세요.");
      return false;
    }
    if (!data.manager_id || data.manager_pin.length < 4) {
      toast.error("2차 공장장/QA 승인자의 ID 및 PIN(4자리 이상)을 입력하세요.");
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
        toast.success("우회 공정 라우팅이 작업자 고유서명과 함께 최종 승인되었습니다.");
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
