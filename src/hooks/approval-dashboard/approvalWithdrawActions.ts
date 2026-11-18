import type { AppUser } from "@/contexts/AuthContext";
import type { ApprovalDocItem } from "./types";
import { toast } from "sonner";
import { v2AuthFetch } from '@/lib/v2/authFetch';

export async function withdrawApprovalDocAction(
  id: string,
  allDocs: ApprovalDocItem[],
  appUser: AppUser | null,
  comment?: string
): Promise<boolean> {
  if (!appUser?.company_code) {
    toast.error("로그인 정보 또는 회사 코드를 확인할 수 없습니다.");
    return false;
  }
  const target = allDocs.find((d) => d.id === id);
  if (!target) {
    toast.error("해당 결재 문서를 찾을 수 없습니다.");
    return false;
  }

  try {
    const bodyData: Record<string, unknown> = {
      instance_id: (target.instance_id as string) || id,
      action: "WITHDRAW",
      expected_version: (target.row_version as number) ?? ((target.version as number) ?? 1),
    };
    if (comment && comment.trim()) {
      bodyData.comment = comment.trim();
    }
    const res = await v2AuthFetch("/api/v2/engines/approval/act", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-company-id": appUser.company_code,
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify(bodyData),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err: any = new Error(json.error || json.message || "결재 회수에 실패했습니다.");
      err.status = res.status;
      err.code = json.code;
      throw err;
    }
    toast.success("결재가 회수되었습니다.");
    return true;
  } catch (e: any) {
    console.error(e);
    toast.error(e.message || "결재 회수에 실패했습니다.");
    return false;
  }
}

export async function resubmitApprovalDocAction(
  id: string,
  updates: Record<string, any>,
  allDocs: ApprovalDocItem[],
  appUser: AppUser | null,
  _comment?: string
): Promise<boolean> {
  if (!appUser?.company_code) {
    toast.error("로그인 정보 또는 회사 코드를 확인할 수 없습니다.");
    return false;
  }
  const target = allDocs.find((d) => d.id === id);
  if (!target) {
    toast.error("해당 결재 문서를 찾을 수 없습니다.");
    return false;
  }

  try {
    const res = await v2AuthFetch("/api/v2/engines/approval/submit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-company-id": appUser.company_code,
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify({
        document_type: (target.document_type || "PURCHASE_ORDER") as string,
        document_id: (target.document_id || target.id) as string,
        amount_krw: target.amount ?? 0,
        ...(updates ? { form_data: updates } : {}),
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || json.message || "재상신에 실패했습니다.");
    toast.success("결재가 재상신되었습니다.");
    return true;
  } catch (e: any) {
    console.error(e);
    toast.error(e.message || "재상신에 실패했습니다.");
    return false;
  }
}
