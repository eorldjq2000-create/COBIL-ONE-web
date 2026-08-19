import { RankWeight, type AppUser } from "@/contexts/AuthContext";
import { ApprovalStep } from "../usePurchaseOrders";
import type { ApprovalDocItem } from "./types";
import { toast } from "sonner";

export interface ApprovalFormData {
  is_enterprise_auto?: boolean;
  amount?: string | number;
  title?: string;
  doc_type?: string;
  leave_type?: string;
  start_date?: string;
  end_date?: string;
  reason?: string;
  content?: string;
  [key: string]: unknown;
}

export async function createApprovalDocAction(formData: ApprovalFormData, approvalLine: ApprovalStep[], appUser: AppUser | null): Promise<boolean> {
  if (!appUser?.company_code) return false;

  try {
    const baseData = {
      requester_uid: appUser.uid,
      requester_name: appUser.user_name || "기안자",
      branch: appUser.branch || "",
      status: "PENDING",
      approval_line: approvalLine,
      current_step_index: 0,
      pending_since: new Date().toISOString(),
      comments: []
    };

    let payload: Record<string, unknown> | null = null;

    if (formData.is_enterprise_auto) {
      const { buildApprovalLineByAmount } = await import('@/hooks/useWorkflowEngine');
      const amountNum = formData.amount ? Number(formData.amount) : 0;
      const autoLine = buildApprovalLineByAmount(amountNum);
      
      payload = {
        is_enterprise_auto: true,
        company_code: appUser.company_code,
        doc_title: formData.title || '엔터프라이즈 자동전결 기안',
        requester_uid: appUser.uid,
        requester_name: appUser.user_name || '기안자',
        total_amount: amountNum,
        current_step_order: 1,
        total_steps: autoLine.length,
        approval_line: autoLine,
        status: "IN_PROGRESS"
      };
    } else if (formData.doc_type === "휴가신청서") {
      payload = {
        ...baseData,
        doc_type: "휴가신청서",
        employee_name: appUser.user_name || "기안자",
        uid: appUser.uid,
        type: formData.leave_type,
        start_date: formData.start_date,
        end_date: formData.end_date,
        reason: formData.reason || ""
      };
    } else {
      payload = {
        ...baseData,
        doc_type: formData.doc_type,
        title: formData.title,
        content: formData.content,
        amount: formData.amount ? Number(formData.amount) : null
      };
    }

    const res = await fetch("/api/approval/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE",
        payload
      })
    });

    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "기안 제출 실패");

    toast.success(formData.is_enterprise_auto ? "엔터프라이즈 자동전결 기안이 성공적으로 제출되었습니다. (/approval/enterprise 확정)" : "결재 요청 기안이 제출되었습니다.");
    return true;
  } catch (err: any) {
    console.error(err);
    toast.error(err.message || "기안 제출 실패");
    return false;
  }
}

export async function reserveApprovalDocAction(id: string, allDocs: ApprovalDocItem[], appUser: AppUser | null): Promise<boolean> {
  if (!appUser?.company_code) return false;
  const target = allDocs.find(d => d.id === id);
  if (!target) return false;

  try {
    const res = await fetch("/api/approval/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "RESERVE",
        collectionName: target._originalCollection || "Approvals",
        approvalId: id
      })
    });

    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "결재 예약 실패");

    toast.success("결재 예약이 완료되었습니다. 내 차례가 오면 자동 승인됩니다.");
    return true;
  } catch (err: any) {
    console.error(err);
    toast.error(err.message || "결재 예약 실패");
    return false;
  }
}

export async function processApprovalDocAction(
  id: string,
  action: "APPROVED" | "REJECTED",
  comment: string,
  allDocs: ApprovalDocItem[],
  appUser: AppUser | null,
  signatureDataUrl?: string
): Promise<boolean> {
  if (!appUser?.company_code) return false;
  const target = allDocs.find(d => d.id === id);
  if (!target) return false;

  const collectionName = target._originalCollection || "Approvals";
  const line = [...(target.approval_line || [])];
  let currentIndex = target.current_step_index || 0;

  const currentStep = line[currentIndex];
  const isMyTurn = currentStep?.uid === appUser.uid;
  const isBranchManager = (appUser.rank === '지점장' || (RankWeight[appUser.rank || '사원'] || 0) >= 50) && appUser.branch === target.branch;
  const isHQAdmin = (RankWeight[appUser.rank || '사원'] || 0) >= 50 || appUser.role === 'master';

  let isProxy = false;
  let actualApproverStr = appUser.user_name || "결재자";

  if (line.length > 0 && !isMyTurn) {
    if (!isBranchManager && !isHQAdmin) {
      const hoursPending = target.pending_since ? (Date.now() - new Date(target.pending_since).getTime()) / 3600000 : 0;
      if (hoursPending < 24) {
        toast.error("결재 권한이 없습니다 (24시간 타임아웃 미달).");
        return false;
      }
    }
    isProxy = true;
    actualApproverStr = `${appUser.user_name} ${appUser.rank || ''} (직권/대리 결재)`;
  }

  try {
    const res = await fetch("/api/approval/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "PROCESS",
        collectionName,
        approvalId: id,
        approvalAction: action,
        comment,
        isProxy,
        actualApproverStr,
        signatureDataUrl
      })
    });

    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "처리에 실패했습니다.");

    toast.success(action === "APPROVED" ? "✅ 승인 완료" : "❌ 반려 완료");
    return true;
  } catch (e: any) {
    console.error(e);
    toast.error(e.message || "처리에 실패했습니다.");
    return false;
  }
}
