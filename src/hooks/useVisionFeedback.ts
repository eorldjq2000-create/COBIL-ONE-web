"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { getAccessSession } from "@/lib/v2/auth";

export interface VisionFeedback {
  inspect_id: string;
  item_id: string;
  ai_prediction: "OK" | "NG"; // AI가 판정한 값
  human_correction: "OK" | "NG"; // 사람이 수정한 진짜 값
  defect_type?: string;
  comments?: string;
}

export function useVisionFeedback() {
  const [submitting, setSubmitting] = useState(false);
  const { appUser } = useAuth();

  const handleSendFeedback = async (data: VisionFeedback) => {
    if (data.ai_prediction === data.human_correction) {
      toast.info("AI 판정과 교정 판정이 일치하여 로그 저장을 스킵합니다.");
      return true;
    }

    setSubmitting(true);
    const session = await getAccessSession().catch(() => null);
    const token =
      session?.token ||
      (typeof localStorage !== "undefined"
        ? localStorage.getItem("cobil_auth_token")
        : "") ||
      "";
    const companyId =
      appUser?.company_code ||
      (typeof localStorage !== "undefined"
        ? localStorage.getItem("cobil_company_code")
        : "") ||
      "COMP-A";
    const memberId = appUser?.uid || data.inspect_id;

    try {
      const res = await fetch("/api/v2/r/ai-feedbacks", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          "x-company-id": companyId,
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          interaction_id: data.inspect_id,
          member_id: memberId,
          rating: data.human_correction === "OK" ? 5 : 1,
          comment: JSON.stringify({
            inspect_id: data.inspect_id,
            item_id: data.item_id,
            ai_prediction: data.ai_prediction,
            human_correction: data.human_correction,
            defect_type: data.defect_type,
            comments: data.comments,
            corrected_at: new Date().toISOString(),
          }),
        }),
      });

      if (res.ok) {
        toast.success(
          "AI 비전 판정 정정 로그가 MLOps 재학습 큐에 적재되었습니다."
        );
        return true;
      } else {
        const errData = await res.json().catch(() => ({}));
        toast.error(errData.error || "피드백 로그 전송 실패");
        return false;
      }
    } catch {
      toast.error("서버 통신 중 장애가 발생했습니다.");
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  return {
    submitting,
    handleSendFeedback,
  };
}
