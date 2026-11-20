import { RankWeight, type AppUser } from "@/contexts/AuthContext";
import type { ApprovalDocItem } from "./types";
import { toast } from "sonner";
import { DEMO_APPROVAL_DOCS } from "@/lib/demoData";
import { v2AuthFetch } from '@/lib/v2/authFetch';

export async function reserveApprovalDocAction(id: string, allDocs: ApprovalDocItem[], appUser: AppUser | null): Promise<boolean> {
  if (id.startsWith('demo-') || DEMO_APPROVAL_DOCS.some(d => d.id === id)) {
    toast.success("결재 예약이 완료되었습니다. 내 차례가 오면 자동 승인됩니다. (데모 체험)");
    return true;
  }
  if (!appUser?.company_code) {
    toast.error("로그인 정보 또는 회사 코드를 확인할 수 없습니다.");
    return false;
  }
  const target = allDocs.find(d => d.id === id);
  if (!target) {
    toast.error("해당 결재 문서를 찾을 수 없습니다.");
    return false;
  }

  // v2 엔진 미지원 (PLAN.md: 결재 예약 승인(RESERVE) v2 로직 부재로 사전 차단)
  toast.error("v2 결재 엔진에서는 예약 승인을 지원하지 않습니다.");
  return false;
}

export async function processApprovalDocAction(
  id: string, action: "APPROVED" | "REJECTED", comment: string,
  allDocs: ApprovalDocItem[], appUser: AppUser | null, signatureDataUrl?: string
): Promise<boolean> {
  const isDemo = id.startsWith('demo-') || DEMO_APPROVAL_DOCS.some(d => d.id === id);
  if (isDemo) {
    const demoTarget = DEMO_APPROVAL_DOCS.find(d => d.id === id) || allDocs.find(d => d.id === id);
    if (demoTarget) {
      demoTarget.status = action;
      const stepIdx = demoTarget.current_step_index || 0;
      if (demoTarget.approval_line?.[stepIdx]) {
        demoTarget.approval_line[stepIdx].status = action;
        (demoTarget.approval_line[stepIdx] as any).stamp_url = signatureDataUrl || (appUser as any)?.stamp_url;
      }
    }
    toast.success(action === "APPROVED" ? "✅ 결재 승인이 완료되었습니다. (데모 체험)" : "❌ 결재가 반려되었습니다. (데모 체험)");
    return true;
  }

  if (!appUser?.company_code) {
    toast.error("로그인 정보 또는 회사 코드를 확인할 수 없습니다.");
    return false;
  }
  const target = allDocs.find(d => d.id === id);
  if (!target) {
    toast.error("해당 결재 문서를 찾을 수 없습니다.");
    return false;
  }

  const collectionName = target._originalCollection || "Approvals";
  const line = [...(target.approval_line || [])];
  let currentIndex = target.current_step_index || 0;
  const currentStep = line[currentIndex];
  const isMyTurn = Boolean(appUser.member_id) && currentStep?.uid === appUser.member_id;
  const isBranchManager = (appUser.rank === '지점장' || (RankWeight[appUser.rank || '사원'] || 0) >= 50) && appUser.branch === target.branch;
  const isHQAdmin = (RankWeight[appUser.rank || '사원'] || 0) >= 50 || appUser.role === 'master';

  let isProxy = false;
  let actualApproverStr = appUser.user_name || "결재자";

  if (line.length > 0 && !isMyTurn) {
    if (!isBranchManager && !isHQAdmin && target.proxy_for_current_step !== true) {
      const hoursPending = target.pending_since ? (Date.now() - new Date(target.pending_since).getTime()) / 3600000 : 0;
      if (hoursPending < 24) {
        toast.error("결재 권한이 없습니다 (24시간 타임아웃 미달).");
        return false;
      }
    }
    isProxy = true;
    actualApproverStr = target.proxy_for_current_step === true ? `${appUser.user_name} ${appUser.rank || ''} (대결)` : `${appUser.user_name} ${appUser.rank || ''} (직권/대리 결재)`;
  }

  try {
    const v2Action = action === "APPROVED" ? "APPROVE" : "REJECT";
    const bodyData: Record<string, unknown> = {
      instance_id: (target.instance_id as string) || id,
      action: v2Action,
      expected_version: (target.row_version as number) ?? ((target.version as number) ?? 1),
    };
    if (comment && comment.trim()) {
      bodyData.comment = comment.trim();
    }
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "x-company-id": appUser.company_code,
      "Idempotency-Key": crypto.randomUUID(),
    };
    const res = await v2AuthFetch("/api/v2/engines/approval/act", {
      method: "POST",
      headers,
      body: JSON.stringify(bodyData),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || json.message || "처리에 실패했습니다.");
    toast.success(action === "APPROVED" ? "✅ 승인 완료" : "❌ 반려 완료");
    return true;
  } catch (e: any) {
    console.error(e);
    toast.error(e.message || "처리에 실패했습니다.");
    return false;
  }
}
