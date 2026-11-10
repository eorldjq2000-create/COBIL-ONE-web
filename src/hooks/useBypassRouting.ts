"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useApiClient } from "@/lib/apiClient";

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
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [loading, setLoading] = useState(false);

  const handleBypassRequest = async (
    data: BypassRequest
  ): Promise<{ success: boolean; reason?: string; error?: string }> => {
    if (!data.reason_code) {
      toast.error("예외 사유 코드를 필수로 선택해야 합니다.");
      return { success: false, reason: "INVALID_INPUT" };
    }
    if (!data.worker_id || data.worker_pin.length < 4) {
      toast.error("1차 담당 작업자의 사번 및 PIN(4자리 이상)을 입력하세요.");
      return { success: false, reason: "INVALID_INPUT" };
    }
    if (!data.manager_id || data.manager_pin.length < 4) {
      toast.error("2차 공장장/QA 승인자의 사번 및 PIN(4자리 이상)을 입력하세요.");
      return { success: false, reason: "INVALID_INPUT" };
    }

    setLoading(true);
    const companyCode =
      appUser?.company_code ||
      (typeof window !== "undefined"
        ? localStorage.getItem("cobil_company_id") || ""
        : "");
    const idempotencyKey =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `idem-${Date.now()}`;

    try {
      const res = await apiFetch(
        `/api/v2/r/routings/${encodeURIComponent(data.work_order_id)}/transition`,
        {
          method: "POST",
          headers: {
            "x-company-id": companyCode,
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            from: "IN_PROGRESS",
            to: "BYPASS_APPROVED",
            bypassData: {
              ...data,
              requested_at: new Date().toISOString(),
            },
          }),
        }
      );

      const resData = await res.json().catch(() => ({}));

      if (res.ok) {
        toast.success(
          "우회 공정 라우팅이 작업자 고유서명과 함께 최종 승인되었습니다."
        );
        return { success: true };
      } else {
        if (resData?.reason !== "NO_PIN_SET") {
          toast.error(
            resData?.error?.message || resData?.error || "우회 승인 처리 실패"
          );
        }
        return {
          success: false,
          reason: resData?.reason || resData?.error?.code,
          error: resData?.error?.message || resData?.error,
        };
      }
    } catch (err: any) {
      toast.error("서버 통신 오류가 발생했습니다.");
      return { success: false, reason: "NETWORK_ERROR", error: err?.message };
    } finally {
      setLoading(false);
    }
  };

  return {
    loading,
    handleBypassRequest,
  };
}
