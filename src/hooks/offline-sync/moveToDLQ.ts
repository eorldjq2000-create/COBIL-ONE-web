import { apiFetch } from "@/lib/apiClient";
import type { PendingAction } from "./types";

/**
 * 전송 실패 보관함(DLQ) 이송 유틸.
 * 원본 파일명, 서명 URL, upload_token, 본문 데이터, 개인정보는 전송하지 않으며
 * 최소한의 식별자(id, collectionName, type)와 일반화된 에러 코드만 전송한다.
 */
export const moveToDLQ = async (action: PendingAction, reason: string) => {
  try {
    if (typeof window !== "undefined" && navigator.onLine) {
      // 일반화된 에러 코드 추출
      const sanitizedReason = reason
        .replace(/https?:\/\/[^\s]+/g, "[URL_MASKED]")
        .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, "[TOKEN_MASKED]")
        .slice(0, 200);

      await apiFetch("/api/system/dlq", {
        method: "POST",
        body: JSON.stringify({
          action_id: action.id,
          original_collection: action.collectionName,
          action_type: action.type,
          // 본문 및 개인정보/토큰 누출 방지를 위한 격리 페이로드
          sanitized_metadata: {
            app_schema_version: action.app_schema_version,
            retryCount: action.retryCount,
            has_offline_files: Boolean(action.offline_files?.length),
            company_id: action.companyId ?? null,
            branch_id: action.branchId ?? null,
          },
          error_message: sanitizedReason,
        }),
      });
    }
  } catch (e) {
    console.error("전송 실패 보관함 이송 실패", e);
  }
};
