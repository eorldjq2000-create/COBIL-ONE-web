"use client";

import { useState, useCallback } from "react";
import { v2Mutate } from "@/lib/v2/client";
import { useHrScope } from "@/hooks/hr/useHrScope";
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
  const scope = useHrScope();

  const decide = useCallback(
    async (
      leaveId: string,
      action: "APPROVED" | "REJECTED",
      _comment?: string,
      _expectedStepIndex?: number
    ) => {
      if (!scope.context.enabled || _comment?.trim() || _expectedStepIndex !== undefined) {
        toast.error(t("결재 의견·단계 지정은 준비 중입니다."));
        return false;
      }
      setProcessingId(leaveId);
      try {
        const path = `/api/v2/r/leave-requests/${encodeURIComponent(leaveId)}/transition`;
        await v2Mutate(path, {
          method: "POST",
          ...scope.context,
          body: JSON.stringify({ from: "SUBMITTED", to: action }),
        });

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
    [options, t, scope.context]
  );

  return {
    decide,
    processingId,
    isProcessing: Boolean(processingId),
  };
}
