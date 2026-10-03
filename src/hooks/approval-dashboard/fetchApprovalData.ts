import { Timestamp } from "firebase/firestore";
import type { ApprovalDocItem } from "./types";

export type ApiFetchFn = (url: string, options?: RequestInit) => Promise<Response>;

interface ApprovalDocsResponse {
  docs?: Record<string, unknown>[];
  error?: string;
  truncated?: boolean;
}

export async function fetchHybridApprovalDocs(
  company_code: string,
  targetMonth: string,
  apiFetch: ApiFetchFn,
  onTruncated?: () => void,
  options?: { pending?: boolean }
): Promise<ApprovalDocItem[]> {
  if (!company_code || !apiFetch) return [];

  const pendingParam = options?.pending ? "&pending=1" : "";
  const res = await apiFetch(`/api/approval/docs?month=${encodeURIComponent(targetMonth)}${pendingParam}`);
  if (!res.ok) {
    const errorData = (await res.json().catch(() => ({}))) as ApprovalDocsResponse;
    throw new Error(errorData.error || `결재 문서 조회 실패 (${res.status})`);
  }

  const data = (await res.json()) as ApprovalDocsResponse;
  if (data?.truncated === true) onTruncated?.();
  const rawDocs = Array.isArray(data?.docs) ? data.docs : [];

  return rawDocs.map((doc) => {
    let created_at = doc.created_at;
    if (typeof created_at === "number") {
      created_at = Timestamp.fromMillis(created_at);
    } else if (typeof created_at === "string") {
      const parsed = Date.parse(created_at);
      created_at = Timestamp.fromMillis(isNaN(parsed) ? 0 : parsed);
    }
    return {
      ...(doc as unknown as ApprovalDocItem),
      created_at: created_at as Timestamp,
    };
  });
}

export async function fetchPendingApprovalDocs(
  company_code: string,
  targetMonth: string,
  apiFetch: ApiFetchFn,
  onTruncated?: () => void
): Promise<ApprovalDocItem[]> {
  return fetchHybridApprovalDocs(company_code, targetMonth, apiFetch, onTruncated, { pending: true });
}
