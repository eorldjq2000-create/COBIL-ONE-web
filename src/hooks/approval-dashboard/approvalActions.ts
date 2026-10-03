import { RankWeight, type AppUser } from "@/contexts/AuthContext";
import { ApprovalStep } from "../usePurchaseOrders";
import type { ApprovalDocItem } from "./types";
import { toast } from "sonner";
import { DEMO_APPROVAL_DOCS } from "@/lib/demoData";
export interface ApprovalFormData {
  is_enterprise_auto?: boolean;
  amount?: string | number;
  title?: string;
  doc_type?: string;
  leave_type?: string;
  leave_hours?: number;
  start_date?: string;
  end_date?: string;
  reason?: string;
  content?: string;
  account_code?: string;
  idempotency_key?: string;
  attached_file_url?: string;
  requester_stamp_url?: string;
  date?: string;
  department_id?: string;
  budget_override_request?: boolean;
  t?: (key: string) => string;
  onCancelled?: () => void;
  [key: string]: unknown;
}
export async function createApprovalDocAction(
  formData: ApprovalFormData,
  approvalLine: ApprovalStep[],
  appUser: AppUser | null,
  tr?: (key: string) => string
): Promise<boolean> {
  if (!appUser?.company_code) return false;
  const t = tr || (typeof formData.t === 'function' ? (formData.t as (k: string) => string) : (k: string) => k);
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
        is_enterprise_auto: true, company_code: appUser.company_code,
        doc_title: formData.title || '엔터프라이즈 자동전결 기안', requester_uid: appUser.uid,
        requester_name: appUser.user_name || '기안자', total_amount: amountNum,
        current_step_order: 1, total_steps: autoLine.length, approval_line: autoLine, status: "IN_PROGRESS",
        ...(formData.idempotency_key ? { idempotency_key: formData.idempotency_key } : {}),
        ...(formData.attached_file_url ? { attached_file_url: formData.attached_file_url } : {}),
        ...(formData.requester_stamp_url ? { requester_stamp_url: formData.requester_stamp_url } : {})
      };
    } else if (formData.doc_type === "휴가신청서") {
      payload = {
        ...baseData, doc_type: "휴가신청서", employee_name: appUser.user_name || "기안자", uid: appUser.uid,
        type: formData.leave_type, start_date: formData.start_date, end_date: formData.end_date, reason: formData.reason || "",
        ...(typeof formData.leave_hours === 'number' ? { leave_hours: formData.leave_hours } : {}),
        ...(formData.idempotency_key ? { idempotency_key: formData.idempotency_key } : {}),
        ...(formData.attached_file_url ? { attached_file_url: formData.attached_file_url } : {}),
        ...(formData.requester_stamp_url ? { requester_stamp_url: formData.requester_stamp_url } : {})
      };
    } else {
      payload = {
        ...baseData, doc_type: formData.doc_type, title: formData.title, content: formData.content,
        amount: formData.amount ? Number(formData.amount) : null,
        ...(formData.account_code ? { account_code: formData.account_code } : {}),
        ...(formData.date ? { date: formData.date } : {}),
        ...(formData.department_id ? { department_id: formData.department_id } : {}),
        ...(formData.idempotency_key ? { idempotency_key: formData.idempotency_key } : {}),
        ...(formData.attached_file_url ? { attached_file_url: formData.attached_file_url } : {}),
        ...(formData.requester_stamp_url ? { requester_stamp_url: formData.requester_stamp_url } : {}),
        ...(formData.is_enterprise_auto !== undefined && formData.is_enterprise_auto !== null ? { is_enterprise_auto: formData.is_enterprise_auto } : {}),
        ...(formData.budget_override_request ? { budget_override_request: true } : {})
      };
    }

    const res = await fetch("/api/approval/approve", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CREATE", payload })
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 409) {
        const confirmMsg = `${json.error || ''}\n${t('대표 승인 요청으로 상신할까요?')}`.trim();
        const confirmFn = typeof window !== 'undefined' && window.confirm ? window.confirm : (typeof confirm !== 'undefined' ? confirm : null);
        const confirmed = confirmFn ? confirmFn(confirmMsg) : false;
        if (!confirmed) {
          formData.onCancelled?.();
          return false;
        }
        const retryRes = await fetch("/api/approval/approve", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "CREATE", payload: { ...payload, budget_override_request: true } })
        });
        const retryJson = await retryRes.json().catch(() => ({}));
        if (!retryRes.ok) throw new Error(retryJson.error || t("기안 제출 실패"));
        toast.success(t("대표 승인 요청으로 상신했습니다"));
        const bCheck = retryJson.budget_check;
        if (bCheck && (bCheck.level === 'NOTIFY' || bCheck.level === 'WARN')) {
          const pctStr = bCheck.projected_pct != null ? ` (${bCheck.projected_pct.toFixed(1)}%)` : '';
          const warnText = bCheck.level === 'WARN' ? t('예산 초과 예정') : t('예산 한도 주의');
          toast.warning(`${warnText}${pctStr}`);
        }
        return true;
      }
      throw new Error(json.error || t("기안 제출 실패"));
    }

    const bCheck = json.budget_check;
    if (bCheck && (bCheck.level === 'NOTIFY' || bCheck.level === 'WARN')) {
      const pctStr = bCheck.projected_pct != null ? ` (${bCheck.projected_pct.toFixed(1)}%)` : '';
      const warnText = bCheck.level === 'WARN' ? t('예산 초과 예정') : t('예산 한도 주의');
      toast.warning(`${warnText}${pctStr}`);
    }

    toast.success(formData.is_enterprise_auto ? t("엔터프라이즈 자동전결 기안이 성공적으로 제출되었습니다. (/approval/enterprise 확정)") : t("결재 요청 기안이 제출되었습니다."));
    return true;
  } catch (err: any) {
    console.error(err);
    toast.error(err.message || t("기안 제출 실패"));
    return false;
  }
}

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

  try {
    const res = await fetch("/api/approval/approve", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "RESERVE", collectionName: target._originalCollection || "Approvals", approvalId: id })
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
  const isMyTurn = currentStep?.uid === appUser.uid;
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
    const bodyData = {
      action: "PROCESS", collectionName, approvalId: id, approvalAction: action,
      comment, isProxy, actualApproverStr, signatureDataUrl, expected_step_index: currentIndex
    };
    const res = await fetch("/api/approval/approve", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bodyData)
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
