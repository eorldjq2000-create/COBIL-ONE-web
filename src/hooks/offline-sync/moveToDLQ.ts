import { apiFetch } from "@/lib/apiClient";
import { PendingAction } from "./types";

export const moveToDLQ = async (action: PendingAction, reason: string) => {
  try {
    if (typeof window !== "undefined" && navigator.onLine) {
      await apiFetch("/api/system/dlq", {
        method: "POST",
        body: JSON.stringify({
          original_collection: action.collectionName,
          payload_data: action.data,
          error_message: reason,
        }),
      });
    }
  } catch (e) {
    console.error("전송 실패 보관함 이송 실패", e);
  }
};
