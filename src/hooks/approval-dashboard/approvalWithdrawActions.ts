import type { AppUser } from "@/contexts/AuthContext";
import type { ApprovalDocItem } from "./types";
import { toast } from "sonner";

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
  const collectionName = target._originalCollection || "Approvals";

  try {
    const res = await fetch("/api/approval/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "WITHDRAW", collectionName, approvalId: id, comment }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "결재 회수에 실패했습니다.");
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
  const collectionName = target._originalCollection || "Approvals";

  try {
    const res = await fetch("/api/approval/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "RESUBMIT", collectionName, approvalId: id, updates, comment }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "재상신에 실패했습니다.");
    toast.success("결재가 재상신되었습니다.");
    return true;
  } catch (e: any) {
    console.error(e);
    toast.error(e.message || "재상신에 실패했습니다.");
    return false;
  }
}
