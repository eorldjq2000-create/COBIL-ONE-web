"use client";

import { useState, useCallback } from "react";
import { apiFetch } from "@/lib/apiClient";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";

export interface LeaveDecisionPayload {
  collectionName: "LeaveRequests";
  approvalId: string;
  approvalAction: "APPROVED" | "REJECTED";
  comment?: string;
  expected_step_index?: number;
}

export function buildLeaveDecisionBody(
  leaveId: string,
  action: "APPROVED" | "REJECTED",
  comment?: string,
  expectedStepIndex?: number
): LeaveDecisionPayload {
  const payload: LeaveDecisionPayload = {
    collectionName: "LeaveRequests",
    approvalId: leaveId,
    approvalAction: action,
  };
  if (comment !== undefined && comment.trim() !== "") {
    payload.comment = comment.trim();
  }
  if (typeof expectedStepIndex === "number") {
    payload.expected_step_index = expectedStepIndex;
  }
  return payload;
}

interface UseLeaveDecisionOptions {
  onRefresh?: () => void | Promise<void>;
}

export function useLeaveDecision(options?: UseLeaveDecisionOptions) {
  const [processingId, setProcessingId] = useState<string | null>(null);
  const { t } = useLanguage();

  const decide = useCallback(
    async (
      leaveId: string,
      action: "APPROVED" | "REJECTED",
      comment?: string,
      expectedStepIndex?: number
    ) => {
      setProcessingId(leaveId);
      try {
        const body = buildLeaveDecisionBody(leaveId, action, comment, expectedStepIndex);
        const res = await apiFetch("/api/approval/approve", {
          method: "POST",
          body: JSON.stringify(body),
        });

        const data = await res.json().catch(() => null);

        if (!res.ok || data?.success === false) {
          const fallback =
            action === "APPROVED"
              ? t("승인 처리에 실패했습니다.")
              : t("반려 처리에 실패했습니다.");
          const errorMsg = data?.error || fallback;
          toast.error(errorMsg);
          return false;
        }

        const successMsg =
          action === "APPROVED"
            ? t("휴가가 승인되었습니다.")
            : t("휴가가 반려되었습니다.");
        toast.success(successMsg);

        if (options?.onRefresh) {
          await options.onRefresh();
        }
        return true;
      } catch (err: unknown) {
        const errorMsg =
          err instanceof Error && err.message
            ? err.message
            : t("처리 중 오류가 발생했습니다.");
        toast.error(errorMsg);
        return false;
      } finally {
        setProcessingId(null);
      }
    },
    [options, t]
  );

  return {
    decide,
    processingId,
    isProcessing: Boolean(processingId),
  };
}
